import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { raiseAlert, resolveAlert } from "./lib/alerts";
import { daysBetween, localToday } from "./lib/dates";
import { firstName } from "./lib/people";

/**
 * Write-side of the n8n → Convex integration. These are *internal* functions:
 * unreachable from clients, only callable from convex/http.ts after the
 * request signature has been verified.
 *
 * Every handler is idempotent on a natural key, so n8n's HTTP retries (and
 * humans re-running executions) converge on the same state:
 *   claim     → reminder:<loanId>:<date>   (+ lease owner = n8n execution id)
 *   reminders → reminder key
 *   receipts  → outbox eventId
 *   failures  → n8n execution id
 *   runs      → n8n execution id
 */

const REMINDER_LEASE_MS = 15 * 60_000;
const MAX_CLAIM = 100;

export const reminderKey = (loanId: string, asOf: string) => `reminder:${loanId}:${asOf}`;

/**
 * Lease today's overdue reminders to one n8n execution.
 *
 * A reminder is handed out only if nobody else holds a live lease and it
 * hasn't been sent today, so two overlapping runs (manual + scheduled, or a
 * retry storm) can never both email the same borrower. Calling again with the
 * same runId returns the same set — the claim itself is retry-safe.
 */
export const claimOverdue = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }) => {
    const now = Date.now();
    const asOf = localToday(now);
    const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const overdue = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", asOf))
      .take(500);

    const items = [];
    let skipped = 0;
    for (const loan of overdue) {
      if (items.length >= MAX_CLAIM) break;
      const key = reminderKey(loan._id, asOf);
      const existing = await ctx.db
        .query("reminders")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      let attempt = 1;
      if (existing) {
        const heldByOther = existing.status === "claimed" && existing.claimedBy !== runId && existing.leaseUntil > now;
        if (existing.status === "sent" || heldByOther) {
          skipped++;
          continue;
        }
        // Same run asking again (HTTP retry) → same attempt. A previously
        // failed or abandoned (lease expired) reminder → next attempt.
        attempt = existing.claimedBy === runId && existing.status === "claimed" ? existing.attempts : existing.attempts + 1;
        await ctx.db.patch(existing._id, {
          status: "claimed",
          claimedBy: runId,
          leaseUntil: now + REMINDER_LEASE_MS,
          attempts: attempt,
        });
      } else {
        await ctx.db.insert("reminders", {
          key,
          loanId: loan._id,
          asOfDate: asOf,
          status: "claimed",
          claimedBy: runId,
          leaseUntil: now + REMINDER_LEASE_MS,
          attempts: 1,
        });
      }
      const [borrower, tool] = await Promise.all([ctx.db.get(loan.borrowerId), ctx.db.get(loan.toolId)]);
      // Minimal reminder contract: who to remind, about what, how late.
      items.push({
        idempotencyKey: key,
        attempt,
        loanId: loan._id,
        borrower: { firstName: firstName(borrower), email: borrower?.email ?? null },
        tool: { name: tool?.name ?? "a borrowed tool" },
        dueDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, asOf),
        loanUrl: `${appUrl}/loans/${loan._id}`,
      });
    }
    const community = await ctx.db.query("community").first();
    return { asOf, runId, leaseExpiresAt: now + REMINDER_LEASE_MS, skipped, community: { name: community?.name ?? "LendLoop" }, items };
  },
});

export const settleReminder = internalMutation({
  args: {
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    executionId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const reminder = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("key", args.idempotencyKey))
      .unique();
    if (!reminder) return { httpStatus: 404, body: { error: "unknown_idempotency_key" } };

    // Replay of the same outcome: acknowledge, change nothing.
    if (reminder.status === args.status) {
      return { httpStatus: 200, body: { ok: true, replayed: true, status: reminder.status } };
    }
    // "sent" is terminal: a late "failed" from a stale retry must not undo it.
    if (reminder.status === "sent") {
      return { httpStatus: 409, body: { error: "already_settled", status: reminder.status } };
    }

    const now = Date.now();
    await ctx.db.patch(reminder._id, {
      status: args.status,
      channel: args.channel,
      executionId: args.executionId,
      error: args.error?.slice(0, 300),
      settledAt: now,
      leaseUntil: now,
    });
    if (args.status === "sent") {
      const loan = await ctx.db.get(reminder.loanId);
      if (loan) {
        await ctx.db.patch(loan._id, {
          lastReminderAt: now,
          reminderCount: (loan.reminderCount ?? 0) + 1,
        });
      }
    }
    return { httpStatus: 200, body: { ok: true, replayed: false, status: args.status } };
  },
});

export const recordReceipt = internalMutation({
  args: {
    eventId: v.string(),
    channel: v.string(),
    executionId: v.optional(v.string()),
  },
  handler: async (ctx, { eventId, channel }) => {
    const row = await ctx.db
      .query("outbox")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .unique();
    if (!row) return { httpStatus: 404, body: { error: "unknown_event" } };
    if (row.receiptAt) return { httpStatus: 200, body: { ok: true, replayed: true } };
    await ctx.db.patch(row._id, { receiptAt: Date.now(), receiptChannel: channel.slice(0, 40) });
    return { httpStatus: 200, body: { ok: true, replayed: false } };
  },
});

export const recordFailure = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
    mode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("workflowFailures")
      .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (existing) return { httpStatus: 200, body: { ok: true, replayed: true } };
    await ctx.db.insert("workflowFailures", {
      ...args,
      workflow: args.workflow.slice(0, 100),
      node: args.node?.slice(0, 100),
      // Error messages can echo payloads; keep them short. n8n keeps the full
      // execution (with its own retention) for whoever needs to dig deeper.
      message: args.message.slice(0, 500),
    });
    await raiseAlert(ctx, "workflow_failure", `n8n workflow "${args.workflow}" failed${args.node ? ` at "${args.node}"` : ""}.`);
    return { httpStatus: 200, body: { ok: true, replayed: false } };
  },
});

export const recordRun = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    startedAt: v.number(),
    finishedAt: v.number(),
    claimed: v.number(),
    sent: v.number(),
    failed: v.number(),
  },
  handler: async (ctx, args) => {
    const dupe = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workflow", (q) => q.eq("workflow", args.workflow))
      .filter((q) => q.eq(q.field("executionId"), args.executionId))
      .first();
    if (dupe) return { httpStatus: 200, body: { ok: true, replayed: true } };
    await ctx.db.insert("workflowRuns", args);
    if (args.workflow === "overdue-reminders") await resolveAlert(ctx, "reminder_workflow_silent");
    return { httpStatus: 200, body: { ok: true, replayed: false } };
  },
});

export const recordSecurityEvent = internalMutation({
  args: { kind: v.string(), endpoint: v.string() },
  handler: async (ctx, { kind, endpoint }) => {
    const bucket = Math.floor(Date.now() / 60_000) * 60_000;
    const row = await ctx.db
      .query("securityEvents")
      .withIndex("by_bucket_kind", (q) => q.eq("bucket", bucket).eq("kind", kind).eq("endpoint", endpoint))
      .unique();
    if (row) await ctx.db.patch(row._id, { count: row.count + 1 });
    else await ctx.db.insert("securityEvents", { bucket, kind, endpoint, count: 1 });
  },
});
