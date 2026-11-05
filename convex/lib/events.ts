import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { NOTIFY_DEFAULTS, type NotifyPrefs, type OutboxEventType } from "./domain";
import { firstName } from "./people";

/**
 * Emit a domain event through the transactional outbox.
 *
 * Called from inside the same mutation that changes the loan, so the outbox
 * row and the scheduled delivery commit atomically with the state change:
 * no "loan approved but notification lost", no "notification for a change
 * that rolled back". Delivery itself happens in convex/outbox.ts.
 *
 * Respects the recipient's notification preferences and never emails someone
 * who isn't an active member (suspended, left, or still applying).
 */

/** Which preference switch controls each event. Membership events always go out. */
const PREF_FOR: Record<OutboxEventType, keyof NotifyPrefs | null> = {
  "loan.requested": "requests",
  "loan.cancelled": "requests",
  "loan.approved": "updates",
  "loan.declined": "updates",
  "loan.returned": "updates",
  "loan.message": "messages",
  "member.requested": null,
  "member.approved": null,
};

export function wantsEmail(recipient: Doc<"users">, type: OutboxEventType): boolean {
  if (type === "member.approved") return true; // the applicant isn't active yet
  if ((recipient.status ?? "active") !== "active") return false;
  const pref = PREF_FOR[type];
  return pref === null ? true : (recipient.notify ?? NOTIFY_DEFAULTS)[pref];
}

async function enqueue(
  ctx: MutationCtx,
  args: { type: OutboxEventType; loanId?: Id<"loans">; recipientId: Id<"users">; actorId?: Id<"users"> },
) {
  const recipient = await ctx.db.get(args.recipientId);
  if (!recipient || !wantsEmail(recipient, args.type)) return null;
  const outboxId = await ctx.db.insert("outbox", {
    eventId: crypto.randomUUID(),
    traceId: randomHex(16),
    type: args.type,
    loanId: args.loanId,
    recipientId: args.recipientId,
    actorId: args.actorId,
    status: "pending",
    attempts: 0,
    nextAttemptAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
  return outboxId;
}

export async function emitLoanEvent(
  ctx: MutationCtx,
  args: {
    type: OutboxEventType;
    loan: Doc<"loans">;
    recipientId: Id<"users">;
    actorId?: Id<"users">;
  },
) {
  return enqueue(ctx, { type: args.type, loanId: args.loan._id, recipientId: args.recipientId, actorId: args.actorId });
}

export async function emitMemberEvent(
  ctx: MutationCtx,
  args: { type: "member.requested" | "member.approved"; recipientId: Id<"users">; actorId?: Id<"users"> },
) {
  return enqueue(ctx, args);
}

function randomHex(bytes: number) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The *entire* contract between LendLoop and n8n for notifications.
 *
 * Data minimisation rules:
 * - Only the recipient's first name and email. Never the counterparty's
 *   contact details, never phone numbers, never surnames.
 * - No free text (request messages, decline notes, thread messages).
 *   Notifications are *pointers, not copies*: the email says what happened and
 *   links back into the app, where the details sit behind authentication.
 * - Built at send time from ids stored in the outbox, so PII is not duplicated
 *   into the outbox table and a user deleted before delivery is not contacted.
 */
export type LoanEventPayload = {
  version: 1;
  eventId: string;
  type: OutboxEventType;
  occurredAt: string;
  traceId: string;
  community: { name: string };
  recipient: { firstName: string; email: string | null };
  actor: { firstName: string } | null;
  /** null for membership events. */
  tool: { name: string } | null;
  loan: { id: string; startDate: string; endDate: string; url: string } | null;
  /** Where the email's button goes. Always inside the app. */
  url: string;
};

export async function buildLoanEventPayload(
  ctx: QueryCtx,
  row: Doc<"outbox">,
  appUrl: string,
): Promise<LoanEventPayload | null> {
  const recipient = await ctx.db.get(row.recipientId);
  if (!recipient || !wantsEmail(recipient, row.type)) return null;
  const base = appUrl.replace(/\/$/, "");
  const community = await ctx.db.query("community").first();
  const actor = row.actorId ? await ctx.db.get(row.actorId) : null;
  let tool: LoanEventPayload["tool"] = null;
  let loan: LoanEventPayload["loan"] = null;
  let url = `${base}/board`;
  if (row.loanId) {
    const doc = await ctx.db.get(row.loanId);
    if (!doc) return null;
    const t = await ctx.db.get(doc.toolId);
    tool = { name: t?.name ?? "a tool" };
    url = `${base}/loans/${doc._id}`;
    loan = { id: doc._id, startDate: doc.startDate, endDate: doc.endDate, url };
  } else if (row.type === "member.requested") {
    url = `${base}/admin/people`;
  }
  return {
    version: 1,
    eventId: row.eventId,
    type: row.type,
    occurredAt: new Date(row._creationTime).toISOString(),
    traceId: row.traceId,
    community: { name: community?.name ?? "LendLoop" },
    recipient: { firstName: firstName(recipient), email: recipient.email ?? null },
    actor: actor ? { firstName: firstName(actor) } : null,
    tool,
    loan,
    url,
  };
}
