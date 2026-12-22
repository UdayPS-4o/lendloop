import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { approvedLoans } from "./lib/availability";
import { addDays, daysBetween, isIsoDate, rangesOverlap, localToday } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { appError, conflict, invalid, notFound } from "./lib/errors";
import { emitLoanEvent } from "./lib/events";
import { isActiveMember, userMutation, userQuery } from "./lib/functions";
import { type LoanAction, nextStatus } from "./lib/loanMachine";
import { publicName } from "./lib/people";
import { type Actor, policy } from "./lib/policy";
import { enforceRateLimit } from "./lib/rateLimit";
import { vCategory, vLoanStatus } from "./lib/validators";

/**
 * What the viewer may do with this loan *right now*.
 *
 * The single source of truth for both the UI (which renders exactly these
 * buttons) and the mutations (which re-check it before acting). Combines:
 * role/ownership policy × state machine × calendar rules.
 */
export function capabilities(actor: Actor, loan: Doc<"loans">, today = localToday()): LoanAction[] {
  const out: LoanAction[] = [];
  if (policy.decideLoan(actor, loan) && nextStatus(loan.status, "approve")) out.push("approve");
  if (policy.decideLoan(actor, loan) && nextStatus(loan.status, "decline")) out.push("decline");
  if (
    policy.cancelLoan(actor, loan) &&
    nextStatus(loan.status, "cancel") &&
    (loan.status === "pending" || loan.startDate > today)
  ) {
    out.push("cancel");
  }
  if (
    policy.markReturned(actor, loan) &&
    nextStatus(loan.status, "markReturned") &&
    loan.startDate <= today
  ) {
    out.push("markReturned");
  }
  return out;
}

/** Load a loan the actor participates in, or fail without revealing it exists. */
async function loadForActor(ctx: QueryCtx, actor: Actor, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan || !policy.viewLoan(actor, loan)) throw notFound("Loan");
  return loan;
}

function requireCapability(actor: Actor, loan: Doc<"loans">, action: LoanAction) {
  if (!capabilities(actor, loan).includes(action)) {
    const isParticipant = loan.ownerId === actor.id || loan.borrowerId === actor.id;
    if (!isParticipant) throw notFound("Loan");
    throw appError("INVALID_TRANSITION", explainRefusal(loan, action));
  }
}

function explainRefusal(loan: Doc<"loans">, action: LoanAction): string {
  if (action === "cancel" && loan.status === "approved") {
    return "This loan has already started — ask the lender to mark it returned.";
  }
  if (action === "markReturned" && loan.status === "approved") {
    return "A loan can be marked returned once it has started.";
  }
  return `This request is ${loan.status}; that action isn't available.`;
}

async function transition(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  patch: Partial<Doc<"loans">>,
) {
  await ctx.db.patch(loan._id, { ...patch, updatedAt: Date.now() });
  return (await ctx.db.get(loan._id))!;
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const request = userMutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate, message }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.status !== "active") throw notFound("Tool");
    if (tool.ownerId === ctx.user._id) throw invalid("You can't borrow your own tool.");
    if (!policy.requestLoan(ctx.actor, tool)) throw notFound("Tool");
    if (!isActiveMember(await ctx.db.get(tool.ownerId))) throw notFound("Tool");

    const today = localToday();
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) throw invalid("Dates must be YYYY-MM-DD.");
    if (startDate < today) throw invalid("The start date is in the past.");
    if (endDate < startDate) throw invalid("The end date is before the start date.");
    if (daysBetween(startDate, endDate) + 1 > LIMITS.maxLoanDays) {
      throw invalid(`Loans can be at most ${LIMITS.maxLoanDays} days.`);
    }
    if (startDate > addDays(today, LIMITS.maxAdvanceDays)) {
      throw invalid(`You can book up to ${LIMITS.maxAdvanceDays} days ahead.`);
    }
    const note = message?.trim();
    if (note && note.length > LIMITS.loanMessage.max) {
      throw invalid(`Keep your message under ${LIMITS.loanMessage.max} characters.`);
    }

    await enforceRateLimit(ctx, "requestLoan", ctx.user._id);

    const range = { startDate, endDate };
    const booked = await approvedLoans(ctx, toolId);
    if (booked.some((l) => rangesOverlap(l, range))) {
      throw conflict("Those dates are already booked. Pick another range.");
    }
    const myPending = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .filter((q) => q.and(q.eq(q.field("toolId"), toolId), q.eq(q.field("status"), "pending")))
      .collect();
    if (myPending.some((l) => rangesOverlap(l, range))) {
      throw conflict("You already have a pending request for these dates.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: ctx.user._id,
      startDate,
      endDate,
      message: note || undefined,
      status: "pending",
      updatedAt: Date.now(),
    });
    const loan = (await ctx.db.get(loanId))!;
    await emitLoanEvent(ctx, {
      type: "loan.requested",
      loan,
      recipientId: tool.ownerId,
      actorId: ctx.user._id,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: "loan.requested",
      targetType: "loan",
      targetId: loanId,
      details: { toolId, startDate, endDate },
    });
    return loanId;
  },
});

export const approve = userMutation({
  args: { loanId: v.id("loans"), note: v.optional(v.string()) },
  returns: v.object({ autoDeclined: v.number() }),
  handler: async (ctx, { loanId, note }) => {
    const loan = await loadForActor(ctx, ctx.actor, loanId);
    requireCapability(ctx.actor, loan, "approve");
    const decisionNote = cleanNote(note);

    // Convex mutations are serializable transactions: this check-then-write
    // cannot race with a concurrent approval of an overlapping request.
    const booked = await approvedLoans(ctx, loan.toolId);
    if (booked.some((l) => rangesOverlap(l, loan))) {
      throw conflict("Those dates were just booked by another approval.");
    }
    if (loan.endDate < localToday()) {
      throw appError("INVALID_TRANSITION", "This request's dates have passed — decline it instead.");
    }

    const now = Date.now();
    const approved = await transition(ctx, loan, { status: "approved", decidedAt: now, decisionNote });
    await emitLoanEvent(ctx, {
      type: "loan.approved",
      loan: approved,
      recipientId: loan.borrowerId,
      actorId: ctx.user._id,
    });

    // Auto-decline other pending requests that now clash, and tell them why.
    const competing = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "pending"))
      .collect();
    let autoDeclined = 0;
    for (const other of competing) {
      if (other._id === loan._id || !rangesOverlap(other, loan)) continue;
      const declined = await transition(ctx, other, {
        status: "declined",
        decidedAt: now,
        decisionNote: "Those dates were booked by another neighbour.",
      });
      await emitLoanEvent(ctx, {
        type: "loan.declined",
        loan: declined,
        recipientId: other.borrowerId,
        actorId: ctx.user._id,
      });
      autoDeclined++;
    }

    await audit(ctx, {
      actor: ctx.user,
      action: "loan.approved",
      targetType: "loan",
      targetId: loanId,
      details: { autoDeclined },
    });
    return { autoDeclined };
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans"), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { loanId, note }) => {
    const loan = await loadForActor(ctx, ctx.actor, loanId);
    requireCapability(ctx.actor, loan, "decline");
    const declined = await transition(ctx, loan, {
      status: "declined",
      decidedAt: Date.now(),
      decisionNote: cleanNote(note),
    });
    await emitLoanEvent(ctx, {
      type: "loan.declined",
      loan: declined,
      recipientId: loan.borrowerId,
      actorId: ctx.user._id,
    });
    await audit(ctx, { actor: ctx.user, action: "loan.declined", targetType: "loan", targetId: loanId });
    return null;
  },
});

export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await loadForActor(ctx, ctx.actor, loanId);
    requireCapability(ctx.actor, loan, "cancel");
    const cancelled = await transition(ctx, loan, { status: "cancelled", cancelledAt: Date.now() });
    await emitLoanEvent(ctx, {
      type: "loan.cancelled",
      loan: cancelled,
      recipientId: loan.ownerId,
      actorId: ctx.user._id,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: "loan.cancelled",
      targetType: "loan",
      targetId: loanId,
      details: { wasStatus: loan.status },
    });
    return null;
  },
});

export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await loadForActor(ctx, ctx.actor, loanId);
    requireCapability(ctx.actor, loan, "markReturned");
    const today = localToday();
    const returned = await transition(ctx, loan, { status: "returned", returnedAt: Date.now() });
    await emitLoanEvent(ctx, {
      type: "loan.returned",
      loan: returned,
      recipientId: loan.borrowerId,
      actorId: ctx.user._id,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: "loan.returned",
      targetType: "loan",
      targetId: loanId,
      details: { daysLate: Math.max(0, daysBetween(loan.endDate, today)) },
    });
    return null;
  },
});

function cleanNote(note: string | undefined) {
  const trimmed = note?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > LIMITS.decisionNote.max) {
    throw invalid(`Keep your note under ${LIMITS.decisionNote.max} characters.`);
  }
  return trimmed;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const vLoanCard = v.object({
  _id: v.id("loans"),
  status: vLoanStatus,
  startDate: v.string(),
  endDate: v.string(),
  createdAt: v.number(),
  overdue: v.boolean(),
  tool: v.object({
    _id: v.id("tools"),
    name: v.string(),
    category: vCategory,
    removed: v.boolean(),
    photoUrl: v.union(v.string(), v.null()),
  }),
  counterpart: v.object({
    id: v.id("users"),
    name: v.string(),
    trusted: v.boolean(),
    role: v.union(v.literal("lender"), v.literal("borrower")),
  }),
  /** The other person wrote in the thread since the viewer last opened it. */
  unread: v.boolean(),
  message: v.union(v.string(), v.null()),
  decisionNote: v.union(v.string(), v.null()),
  actions: v.array(v.string()),
  automation: v.object({
    lastReminderAt: v.union(v.number(), v.null()),
    reminderCount: v.number(),
    lastNotice: v.union(
      v.null(),
      v.object({ type: v.string(), status: v.string(), at: v.number(), confirmed: v.boolean() }),
    ),
  }),
});

export function hasUnread(loan: Doc<"loans">, viewerId: string) {
  if (!loan.lastMessageAt || loan.lastMessageBy === viewerId) return false;
  const readAt = loan.ownerId === viewerId ? loan.ownerReadAt : loan.borrowerId === viewerId ? loan.borrowerReadAt : undefined;
  if (loan.ownerId !== viewerId && loan.borrowerId !== viewerId) return false;
  return (readAt ?? 0) < loan.lastMessageAt;
}

async function toCard(ctx: QueryCtx, actor: Actor, loan: Doc<"loans">, today: string) {
  const tool = await ctx.db.get(loan.toolId);
  const viewerIsOwner = loan.ownerId === actor.id;
  const canReadNotes = policy.readNotes(actor, loan);
  const otherId = viewerIsOwner ? loan.borrowerId : loan.ownerId;
  const other = await ctx.db.get(otherId);
  const lastOutbox = await ctx.db
    .query("outbox")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .order("desc")
    .filter((q) => q.neq(q.field("type"), "loan.message"))
    .first();
  return {
    _id: loan._id,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    createdAt: loan._creationTime,
    overdue: loan.status === "approved" && loan.endDate < today,
    tool: {
      _id: loan.toolId,
      name: tool?.name ?? "Removed tool",
      category: tool?.category ?? "other",
      removed: tool?.status !== "active",
      photoUrl: tool?.status === "active" && tool.photoId ? await ctx.storage.getUrl(tool.photoId) : null,
    },
    counterpart: {
      id: otherId,
      name: publicName(other),
      trusted: other?.trustedLender ?? false,
      role: viewerIsOwner ? ("borrower" as const) : ("lender" as const),
    },
    unread: hasUnread(loan, actor.id),
    // Free text is only shown to the two participants, not to admins.
    message: canReadNotes ? (loan.message ?? null) : null,
    decisionNote: canReadNotes ? (loan.decisionNote ?? null) : null,
    actions: capabilities(actor, loan, today),
    automation: {
      lastReminderAt: loan.lastReminderAt ?? null,
      reminderCount: loan.reminderCount ?? 0,
      lastNotice: lastOutbox
        ? {
            type: lastOutbox.type,
            status: lastOutbox.status,
            at: lastOutbox.receiptAt ?? lastOutbox.deliveredAt ?? lastOutbox._creationTime,
            confirmed: lastOutbox.receiptAt !== undefined,
          }
        : null,
    },
  };
}

const STATUS_ORDER: Record<Doc<"loans">["status"], number> = {
  pending: 0,
  approved: 1,
  returned: 2,
  declined: 3,
  cancelled: 4,
};

function sortCards<T extends { status: Doc<"loans">["status"]; overdue: boolean; createdAt: number }>(cards: T[]) {
  return cards.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.createdAt - a.createdAt,
  );
}

/** "My requests": things I asked to borrow. */
export const myRequests = userQuery({
  args: {},
  returns: v.array(vLoanCard),
  handler: async (ctx) => {
    const today = localToday();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .order("desc")
      .take(200);
    return sortCards(await Promise.all(loans.map((l) => toCard(ctx, ctx.actor, l, today))));
  },
});

/** "Incoming requests": people asking to borrow my tools. */
export const incoming = userQuery({
  args: {},
  returns: v.array(vLoanCard),
  handler: async (ctx) => {
    const today = localToday();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(200);
    return sortCards(await Promise.all(loans.map((l) => toCard(ctx, ctx.actor, l, today))));
  },
});

/** Badge counts for the navigation. */
export const counts = userQuery({
  args: {},
  returns: v.object({
    incomingPending: v.number(),
    myActive: v.number(),
    unreadIncoming: v.number(),
    unreadRequests: v.number(),
  }),
  handler: async (ctx) => {
    const lending = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .filter((q) => q.or(q.eq(q.field("status"), "pending"), q.eq(q.field("status"), "approved")))
      .collect();
    const borrowing = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .filter((q) => q.or(q.eq(q.field("status"), "pending"), q.eq(q.field("status"), "approved")))
      .collect();
    return {
      incomingPending: lending.filter((l) => l.status === "pending").length,
      myActive: borrowing.length,
      unreadIncoming: lending.filter((l) => hasUnread(l, ctx.user._id)).length,
      unreadRequests: borrowing.filter((l) => hasUnread(l, ctx.user._id)).length,
    };
  },
});

const vTimelineItem = v.object({
  at: v.number(),
  kind: v.union(v.literal("status"), v.literal("automation"), v.literal("reminder")),
  title: v.string(),
  detail: v.union(v.string(), v.null()),
  tone: v.union(v.literal("neutral"), v.literal("ok"), v.literal("warn"), v.literal("error")),
  traceId: v.union(v.string(), v.null()),
});

const EVENT_LABEL: Record<string, string> = {
  "loan.requested": "request",
  "loan.approved": "approval",
  "loan.declined": "decline",
  "loan.cancelled": "cancellation",
  "loan.returned": "return",
};

/** Loan detail with its full lifecycle + automation timeline. */
export const get = userQuery({
  args: { loanId: v.id("loans") },
  returns: v.object({
    loan: vLoanCard,
    timeline: v.array(vTimelineItem),
    /** Where and how to collect: the owner, and the borrower once approved. */
    pickupNote: v.union(v.string(), v.null()),
    thread: v.object({ canRead: v.boolean(), canSend: v.boolean() }),
  }),
  handler: async (ctx, { loanId }) => {
    const loan = await loadForActor(ctx, ctx.actor, loanId);
    const today = localToday();
    const card = await toCard(ctx, ctx.actor, loan, today);
    const tool = await ctx.db.get(loan.toolId);
    const pickupNote = policy.viewPickupNote(ctx.actor, loan) && tool?.status === "active" ? (tool.pickupNote ?? null) : null;
    const youAreBorrower = loan.borrowerId === ctx.user._id;
    const timeline: (typeof vTimelineItem.type)[] = [];
    const push = (item: Omit<typeof vTimelineItem.type, "traceId"> & { traceId?: string }) =>
      timeline.push({ ...item, traceId: item.traceId ?? null });

    const days = daysBetween(loan.startDate, loan.endDate) + 1;
    // A decision can't precede the request it answers (clock skew, seeded data).
    const after = (t: number) => Math.max(t, loan._creationTime + 1);
    push({ at: loan._creationTime, kind: "status", title: "Request sent", detail: `For ${days} ${days === 1 ? "day" : "days"}`, tone: "neutral" });
    if (loan.decidedAt) {
      push({
        at: after(loan.decidedAt),
        kind: "status",
        title: loan.status === "declined" ? "Declined" : "Approved",
        detail: card.decisionNote,
        tone: loan.status === "declined" ? "warn" : "ok",
      });
    }
    if (loan.cancelledAt) push({ at: after(loan.cancelledAt), kind: "status", title: "Cancelled", detail: card.decisionNote, tone: "warn" });
    if (loan.returnedAt) push({ at: after(loan.returnedAt), kind: "status", title: "Returned", detail: null, tone: "ok" });

    const outbox = await ctx.db
      .query("outbox")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .collect();
    for (const row of outbox) {
      if (row.type === "loan.message") continue; // the thread itself shows these
      if (row.status === "skipped") continue; // recipient has these emails switched off
      const who = row.recipientId === ctx.user._id ? "you" : row.recipientId === loan.borrowerId ? "the borrower" : "the lender";
      const what = EVENT_LABEL[row.type] ?? row.type;
      if (row.receiptAt) {
        push({ at: row.receiptAt, kind: "automation", title: `Notified ${who} about the ${what}`, detail: `via ${row.receiptChannel ?? "n8n"}`, tone: "ok", traceId: row.traceId });
      } else if (row.status === "delivered") {
        push({ at: row.deliveredAt ?? row._creationTime, kind: "automation", title: `Notification about the ${what} queued in n8n`, detail: "awaiting delivery receipt", tone: "neutral", traceId: row.traceId });
      } else if (row.status === "dead") {
        push({ at: row._creationTime, kind: "automation", title: `Couldn't notify ${who} about the ${what}`, detail: "The team has been alerted.", tone: "error", traceId: row.traceId });
      } else {
        push({ at: row._creationTime, kind: "automation", title: `Notifying ${who} about the ${what}`, detail: row.attempts > 0 ? `retrying (attempt ${row.attempts + 1})` : null, tone: "neutral", traceId: row.traceId });
      }
    }

    const reminders = await ctx.db
      .query("reminders")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .collect();
    for (const r of reminders) {
      const what = r.kind === "due_soon" ? "Due-tomorrow heads-up" : "Overdue reminder";
      if (r.status === "sent") {
        push({ at: r.settledAt ?? r._creationTime, kind: "reminder", title: youAreBorrower ? `${what} sent to you` : `${what} sent to the borrower`, detail: r.channel ? `via ${r.channel}` : null, tone: r.kind === "due_soon" ? "neutral" : "warn" });
      } else if (r.status === "failed") {
        push({ at: r.settledAt ?? r._creationTime, kind: "reminder", title: `${what} failed`, detail: r.kind === "due_soon" ? "Not retried: the loan is overdue the day after." : "Will retry on the next daily run.", tone: "error" });
      }
    }

    // Newest first; for equal timestamps keep lifecycle order (later push = newer).
    const order = new Map(timeline.map((item, i) => [item, i]));
    timeline.sort((a, b) => b.at - a.at || order.get(b)! - order.get(a)!);
    return {
      loan: card,
      timeline,
      pickupNote,
      thread: { canRead: policy.readMessages(ctx.actor, loan), canSend: policy.sendMessage(ctx.actor, loan) },
    };
  },
});
