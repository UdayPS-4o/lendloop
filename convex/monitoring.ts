import { internalMutation } from "./_generated/server";
import { raiseAlert, resolveAlert } from "./lib/alerts";

/**
 * Detection for failures that can't report themselves.
 *
 * An n8n error workflow catches a node that throws. It cannot catch n8n being
 * down, the schedule trigger being disabled, a credential expiring before the
 * first node, or a run that silently processes nothing. So Convex watches the
 * *absence* of expected signals too (a dead-man's switch).
 */

const HOUR = 3_600_000;
const REMINDER_RUN_GRACE_MS = 26 * HOUR; // daily schedule + 2h slack
const RECEIPT_GRACE_MS = 10 * 60_000;
const SIGNATURE_FAILURE_THRESHOLD = 10;

export const check = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const integrationConfigured = Boolean(process.env.N8N_BASE_URL);

    // 1. Dead-man's switch for the daily overdue workflow.
    const lastRun = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workflow", (q) => q.eq("workflow", "overdue-reminders"))
      .order("desc")
      .first();
    if (integrationConfigured && (!lastRun || now - lastRun.finishedAt > REMINDER_RUN_GRACE_MS)) {
      await raiseAlert(
        ctx,
        "reminder_workflow_silent",
        lastRun
          ? `The overdue-reminder workflow last reported ${Math.round((now - lastRun.finishedAt) / HOUR)}h ago (expected daily). Is n8n up and the workflow active?`
          : "The overdue-reminder workflow has never reported a run. Activate it in n8n (or run it once manually).",
      );
    } else {
      await resolveAlert(ctx, "reminder_workflow_silent");
    }

    // 2. Reminder leases that expired without a write-back: n8n claimed work
    //    and then died, or the write-back itself kept failing.
    const expired = await ctx.db
      .query("reminders")
      .withIndex("by_status_lease", (q) => q.eq("status", "claimed").lt("leaseUntil", now))
      .take(50);
    if (expired.length > 0) {
      await raiseAlert(ctx, "reminder_lease_expired", `${expired.length} reminder(s) were claimed by n8n but never confirmed.`);
    } else {
      await resolveAlert(ctx, "reminder_lease_expired");
    }

    // 3. Delivered to n8n, but no "notification sent" receipt came back.
    const recent = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "delivered").gt("nextAttemptAt", now - 24 * HOUR))
      .take(200);
    const unconfirmed = recent.filter((r) => !r.receiptAt && (r.deliveredAt ?? 0) < now - RECEIPT_GRACE_MS);
    if (unconfirmed.length > 0) {
      await raiseAlert(ctx, "missing_receipts", `${unconfirmed.length} notification(s) were accepted by n8n but never confirmed as sent.`);
    } else {
      await resolveAlert(ctx, "missing_receipts");
    }

    // 4. Dead letters: resolve automatically once the queue is drained.
    const dead = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "dead"))
      .filter((q) => q.eq(q.field("dismissedAt"), undefined))
      .first();
    if (!dead) await resolveAlert(ctx, "outbox_dead_letter");

    // 5. Spike of rejected signatures in the last hour.
    const events = await ctx.db
      .query("securityEvents")
      .withIndex("by_bucket_kind", (q) => q.gt("bucket", now - HOUR))
      .collect();
    const rejected = events.reduce((n, e) => n + e.count, 0);
    if (rejected >= SIGNATURE_FAILURE_THRESHOLD) {
      await raiseAlert(ctx, "signature_failures", `${rejected} inbound requests failed signature checks in the last hour.`);
    } else {
      await resolveAlert(ctx, "signature_failures");
    }
  },
});

/**
 * Retention. Operational data is kept only as long as it is useful.
 * The audit log is never pruned (it is the record), and it holds no PII.
 */
export const prune = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const DAY = 24 * HOUR;
    let deleted = 0;
    const attempts = await ctx.db
      .query("deliveryAttempts")
      .filter((q) => q.lt(q.field("_creationTime"), now - 30 * DAY))
      .take(500);
    for (const row of attempts) {
      await ctx.db.delete(row._id);
      deleted++;
    }
    const security = await ctx.db
      .query("securityEvents")
      .withIndex("by_bucket_kind", (q) => q.lt("bucket", now - 30 * DAY))
      .take(500);
    for (const row of security) {
      await ctx.db.delete(row._id);
      deleted++;
    }
    const limits = await ctx.db
      .query("rateLimits")
      .filter((q) => q.lt(q.field("windowStart"), now - DAY))
      .take(500);
    for (const row of limits) {
      await ctx.db.delete(row._id);
      deleted++;
    }

    // Loan threads: kept for 180 days after the loan closed, then deleted.
    // They exist to arrange a pickup, not as a permanent record.
    const closed = await ctx.db
      .query("loans")
      .filter((q) =>
        q.and(
          q.neq(q.field("status"), "pending"),
          q.neq(q.field("status"), "approved"),
          q.neq(q.field("lastMessageAt"), undefined),
          q.lt(q.field("updatedAt"), now - 180 * DAY),
        ),
      )
      .take(50);
    for (const loan of closed) {
      const messages = await ctx.db.query("loanMessages").withIndex("by_loan", (q) => q.eq("loanId", loan._id)).take(200);
      for (const m of messages) {
        await ctx.db.delete(m._id);
        deleted++;
      }
      if (messages.length < 200) {
        await ctx.db.patch(loan._id, { lastMessageAt: undefined, lastMessageBy: undefined });
      }
    }

    // Photos uploaded but never attached to a listing (abandoned forms).
    // Each file is looked at while it's 1–8 days old: a week of slack if the
    // job misses a run, without rescanning every photo ever uploaded.
    const files = await ctx.db.system
      .query("_storage")
      .filter((q) => q.and(q.lt(q.field("_creationTime"), now - DAY), q.gt(q.field("_creationTime"), now - 8 * DAY)))
      .take(500);
    if (files.length) {
      const attached = new Set(
        (await ctx.db.query("tools").withIndex("by_status", (q) => q.eq("status", "active")).collect())
          .map((t) => t.photoId)
          .filter(Boolean),
      );
      for (const f of files) {
        if (!attached.has(f._id)) {
          await ctx.storage.delete(f._id);
          deleted++;
        }
      }
    }
    return { deleted };
  },
});
