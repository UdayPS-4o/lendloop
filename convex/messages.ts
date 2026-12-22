import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { LIMITS } from "./lib/domain";
import { appError, invalid, notFound } from "./lib/errors";
import { emitLoanEvent } from "./lib/events";
import { userMutation, userQuery } from "./lib/functions";
import { publicName } from "./lib/people";
import { type Actor, policy } from "./lib/policy";
import { enforceRateLimit } from "./lib/rateLimit";

/**
 * The thread on a loan: how two neighbours agree on pickup and return without
 * swapping phone numbers. Private to the two of them — admins can see that a
 * loan exists, not what was said (policy.readMessages).
 *
 * Email is a nudge, not a copy: "Priya sent you a message about the drill",
 * at most once per EMAIL_QUIET_MS per person per loan, so a quick back-and-
 * forth doesn't become ten emails.
 */
const EMAIL_QUIET_MS = 10 * 60_000;
const PAGE = 100;

async function loadThread(ctx: QueryCtx, actor: Actor, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  // Same answer for "no such loan" and "not your thread".
  if (!loan || !policy.readMessages(actor, loan)) throw notFound("Conversation");
  return loan;
}

export const list = userQuery({
  args: { loanId: v.id("loans") },
  returns: v.object({
    messages: v.array(
      v.object({
        _id: v.id("loanMessages"),
        at: v.number(),
        body: v.string(),
        mine: v.boolean(),
        author: v.string(),
      }),
    ),
    otherReadAt: v.union(v.number(), v.null()),
    /** True when the thread is longer than the page shown (older messages are cut off). */
    hasMore: v.boolean(),
  }),
  handler: async (ctx, { loanId }) => {
    const loan = await loadThread(ctx, ctx.actor, loanId);
    const fetched = await ctx.db
      .query("loanMessages")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(PAGE + 1);
    const hasMore = fetched.length > PAGE;
    const rows = hasMore ? fetched.slice(0, PAGE) : fetched;
    const names = new Map<string, string>();
    for (const id of [loan.ownerId, loan.borrowerId]) names.set(id, publicName(await ctx.db.get(id)));
    const viewerIsOwner = loan.ownerId === ctx.user._id;
    return {
      messages: rows.reverse().map((m) => ({
        _id: m._id,
        at: m._creationTime,
        body: m.body,
        mine: m.authorId === ctx.user._id,
        author: names.get(m.authorId) ?? "A neighbour",
      })),
      // "Seen" marker for the sender's last message.
      otherReadAt: (viewerIsOwner ? loan.borrowerReadAt : loan.ownerReadAt) ?? null,
      hasMore,
    };
  },
});

export const send = userMutation({
  args: { loanId: v.id("loans"), body: v.string() },
  returns: v.id("loanMessages"),
  handler: async (ctx, { loanId, body }) => {
    const loan = await loadThread(ctx, ctx.actor, loanId);
    if (!policy.sendMessage(ctx.actor, loan)) {
      throw appError("INVALID_TRANSITION", `This loan is ${loan.status}, so the conversation is closed.`);
    }
    const text = body.trim().replace(/\n{3,}/g, "\n\n");
    if (!text) throw invalid("Write a message first.");
    if (text.length > LIMITS.threadMessage.max) {
      throw invalid(`Keep messages under ${LIMITS.threadMessage.max} characters.`);
    }
    await enforceRateLimit(ctx, "sendMessage", ctx.user._id);

    const now = Date.now();
    const id = await ctx.db.insert("loanMessages", { loanId, authorId: ctx.user._id, body: text });
    const viewerIsOwner = loan.ownerId === ctx.user._id;
    await ctx.db.patch(loanId, {
      lastMessageAt: now,
      lastMessageBy: ctx.user._id,
      ...(viewerIsOwner ? { ownerReadAt: now } : { borrowerReadAt: now }),
    });
    const recipientId = viewerIsOwner ? loan.borrowerId : loan.ownerId;
    if (!(await emailedRecently(ctx, loan, recipientId, now))) {
      await emitLoanEvent(ctx, { type: "loan.message", loan, recipientId, actorId: ctx.user._id });
    }
    return id;
  },
});

async function emailedRecently(ctx: MutationCtx, loan: Doc<"loans">, recipientId: Id<"users">, now: number) {
  const recent = await ctx.db
    .query("outbox")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .order("desc")
    .filter((q) =>
      q.and(
        q.eq(q.field("type"), "loan.message"),
        q.eq(q.field("recipientId"), recipientId),
        q.gt(q.field("_creationTime"), now - EMAIL_QUIET_MS),
      ),
    )
    .first();
  return recent !== null;
}

export const markRead = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await loadThread(ctx, ctx.actor, loanId);
    const field = loan.ownerId === ctx.user._id ? "ownerReadAt" : "borrowerReadAt";
    // Only write when it changes something: keeps subscriptions quiet.
    if (loan.lastMessageAt && (loan[field] ?? 0) < loan.lastMessageAt) {
      await ctx.db.patch(loanId, { [field]: Date.now() });
    }
    return null;
  },
});
