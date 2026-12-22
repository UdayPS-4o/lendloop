import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { audit, verifyChain } from "./lib/audit";
import { chaosAllowed, getChaos } from "./lib/chaos";
import { localToday } from "./lib/dates";
import { forbidden, invalid, notFound } from "./lib/errors";
import { adminMutation, adminQuery, authorize } from "./lib/functions";
import { N8N_PATHS, n8nUrl } from "./lib/n8n";
import { publicName } from "./lib/people";
import { policy } from "./lib/policy";
import { parseKeyring } from "./lib/signing";

/**
 * Admin "control room": the integration, observed live. Everything here is
 * reactive, so a retry, a receipt or a dead letter appears the moment it
 * happens without refreshing.
 */

const DAY = 24 * 3_600_000;

function percentile(values: number[], p: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

function keyringStatus(raw: string | undefined) {
  try {
    const keys = parseKeyring(raw);
    // Key ids only — secrets never leave the server.
    return { configured: true, activeKid: keys[0].kid, acceptedKids: keys.map((k) => k.kid), error: null };
  } catch (e) {
    return { configured: false, activeKid: null, acceptedKids: [], error: (e as Error).message };
  }
}

export const overview = adminQuery({
  args: {},
  handler: async (ctx) => {
    authorize(policy.viewOperations(ctx.actor));
    const now = Date.now();

    const byStatus = async (status: Doc<"outbox">["status"], since = 0) =>
      ctx.db
        .query("outbox")
        .withIndex("by_status_next", (q) => q.eq("status", status).gt("nextAttemptAt", since))
        .take(1000);
    const [pending, delivering, retrying, delivered24h, deadAll] = await Promise.all([
      byStatus("pending"),
      byStatus("delivering"),
      byStatus("retrying"),
      byStatus("delivered", now - DAY),
      byStatus("dead"),
    ]);
    const dead = deadAll.filter((r) => !r.dismissedAt);

    const attempts24h = await ctx.db
      .query("deliveryAttempts")
      .filter((q) => q.gt(q.field("_creationTime"), now - DAY))
      .take(2000);
    const latencies = attempts24h.filter((a) => a.ok).map((a) => a.latencyMs);

    const recent = await ctx.db.query("outbox").order("desc").take(30);
    const describe = async (r: Doc<"outbox">) => {
      const recipient = await ctx.db.get(r.recipientId);
      return {
        _id: r._id,
        eventId: r.eventId,
        traceId: r.traceId,
        type: r.type,
        status: r.status,
        attempts: r.attempts,
        nextAttemptAt: r.nextAttemptAt,
        lastError: r.lastError ?? null,
        lastStatusCode: r.lastStatusCode ?? null,
        createdAt: r._creationTime,
        deliveredAt: r.deliveredAt ?? null,
        receiptAt: r.receiptAt ?? null,
        receiptChannel: r.receiptChannel ?? null,
        loanId: r.loanId,
        recipient: publicName(recipient),
      };
    };

    const today = localToday(now);
    const remindersRecent = await ctx.db.query("reminders").order("desc").take(20);
    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workflow", (q) => q.eq("workflow", "overdue-reminders"))
      .order("desc")
      .take(10);
    const failures = await ctx.db.query("workflowFailures").order("desc").take(15);
    const alerts = await ctx.db
      .query("alerts")
      .filter((q) => q.eq(q.field("resolvedAt"), undefined))
      .collect();
    const security = await ctx.db
      .query("securityEvents")
      .withIndex("by_bucket_kind", (q) => q.gt("bucket", now - DAY))
      .collect();
    const securityByKind: Record<string, number> = {};
    for (const e of security) securityByKind[e.kind] = (securityByKind[e.kind] ?? 0) + e.count;

    const webhookUrl = n8nUrl(N8N_PATHS.loanEvents);
    return {
      now,
      config: {
        webhookHost: webhookUrl ? safeHost(webhookUrl) : null,
        outbound: keyringStatus(process.env.N8N_EVENTS_SIGNING_KEYS),
        inbound: keyringStatus(process.env.N8N_CALLBACK_SIGNING_KEYS),
        appUrl: process.env.APP_URL ?? null,
        webhookTokenConfigured: Boolean(process.env.N8N_WEBHOOK_TOKEN),
      },
      pipeline: {
        pending: pending.length,
        delivering: delivering.length,
        retrying: retrying.length,
        delivered24h: delivered24h.length,
        confirmed24h: delivered24h.filter((r) => r.receiptAt).length,
        dead: dead.length,
      },
      latency: {
        p50: percentile(latencies, 50),
        p95: percentile(latencies, 95),
        attempts24h: attempts24h.length,
        failedAttempts24h: attempts24h.filter((a) => !a.ok).length,
        chaosAttempts24h: attempts24h.filter((a) => a.chaos).length,
      },
      recent: await Promise.all(recent.map(describe)),
      deadLetters: await Promise.all(dead.slice(0, 20).map(describe)),
      reminders: {
        today: {
          claimed: remindersRecent.filter((r) => r.asOfDate === today && r.status === "claimed").length,
          sent: remindersRecent.filter((r) => r.asOfDate === today && r.status === "sent").length,
          failed: remindersRecent.filter((r) => r.asOfDate === today && r.status === "failed").length,
        },
        recent: remindersRecent.map((r) => ({
          _id: r._id,
          key: r.key,
          loanId: r.loanId,
          asOfDate: r.asOfDate,
          status: r.status,
          attempts: r.attempts,
          channel: r.channel ?? null,
          leaseUntil: r.leaseUntil,
          settledAt: r.settledAt ?? null,
          executionId: r.executionId ?? r.claimedBy,
        })),
      },
      runs: runs.map((r) => ({
        executionId: r.executionId,
        startedAt: r.startedAt,
        finishedAt: r.finishedAt,
        claimed: r.claimed,
        sent: r.sent,
        failed: r.failed,
      })),
      failures: failures.map((f) => ({
        _id: f._id,
        executionId: f.executionId,
        workflow: f.workflow,
        node: f.node ?? null,
        message: f.message,
        at: f._creationTime,
        acknowledged: Boolean(f.acknowledgedAt),
      })),
      alerts: alerts.map((a) => ({ _id: a._id, kind: a.kind, message: a.message, openedAt: a.openedAt, lastSeenAt: a.lastSeenAt })),
      security: securityByKind,
      chaos: { ...(await getChaos(ctx)), allowed: chaosAllowed() },
    };
  },
});

function safeHost(url: string) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "invalid URL";
  }
}

export const attempts = adminQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    authorize(policy.viewOperations(ctx.actor));
    const rows = await ctx.db
      .query("deliveryAttempts")
      .withIndex("by_outbox", (q) => q.eq("outboxId", outboxId))
      .collect();
    return rows.map((a) => ({
      attempt: a.attempt,
      at: a._creationTime,
      ok: a.ok,
      statusCode: a.statusCode ?? null,
      latencyMs: a.latencyMs,
      error: a.error ?? null,
      chaos: a.chaos ?? false,
    }));
  },
});

export const replay = adminMutation({
  args: { outboxId: v.id("outbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    authorize(policy.replayDelivery(ctx.actor));
    const row = await ctx.db.get(outboxId);
    if (!row) throw notFound("Delivery");
    if (row.status !== "dead") throw invalid("Only dead letters can be replayed.");
    // Same eventId on purpose: if n8n did process it before we gave up
    // (e.g. a timeout after success), its dedupe drops the replay.
    await ctx.db.patch(outboxId, {
      status: "pending",
      attempts: 0,
      nextAttemptAt: Date.now(),
      dismissedAt: undefined,
      lastError: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
    await audit(ctx, { actor: ctx.user, action: "ops.delivery_replayed", targetType: "outbox", targetId: outboxId, details: { eventId: row.eventId } });
    return null;
  },
});

export const replayAllDead = adminMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    authorize(policy.replayDelivery(ctx.actor));
    const dead = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "dead"))
      .filter((q) => q.eq(q.field("dismissedAt"), undefined))
      .take(100);
    for (const row of dead) {
      await ctx.db.patch(row._id, { status: "pending", attempts: 0, nextAttemptAt: Date.now(), lastError: undefined });
      await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId: row._id });
    }
    await audit(ctx, { actor: ctx.user, action: "ops.dead_letters_replayed", targetType: "outbox", targetId: "*", details: { count: dead.length } });
    return dead.length;
  },
});

export const dismiss = adminMutation({
  args: { outboxId: v.id("outbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    authorize(policy.replayDelivery(ctx.actor));
    const row = await ctx.db.get(outboxId);
    if (!row || row.status !== "dead") throw notFound("Dead letter");
    await ctx.db.patch(outboxId, { dismissedAt: Date.now() });
    await audit(ctx, { actor: ctx.user, action: "ops.dead_letter_dismissed", targetType: "outbox", targetId: outboxId });
    return null;
  },
});

export const acknowledgeFailure = adminMutation({
  args: { failureId: v.id("workflowFailures") },
  returns: v.null(),
  handler: async (ctx, { failureId }) => {
    authorize(policy.viewOperations(ctx.actor));
    await ctx.db.patch(failureId, { acknowledgedAt: Date.now(), acknowledgedBy: ctx.user._id });
    const open = await ctx.db
      .query("workflowFailures")
      .filter((q) => q.eq(q.field("acknowledgedAt"), undefined))
      .first();
    if (!open) {
      const alert = await ctx.db
        .query("alerts")
        .withIndex("by_kind_open", (q) => q.eq("kind", "workflow_failure").eq("resolvedAt", undefined))
        .first();
      if (alert) await ctx.db.patch(alert._id, { resolvedAt: Date.now() });
    }
    return null;
  },
});

export const setChaos = adminMutation({
  args: {
    failureRate: v.number(),
    corruptSignatures: v.boolean(),
    minutes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { failureRate, corruptSignatures, minutes }) => {
    authorize(policy.configureChaos(ctx.actor));
    if (minutes > 0 && !chaosAllowed()) throw forbidden("Failure injection is only available on demo deployments (DEMO_MODE=true).");
    if (failureRate < 0 || failureRate > 1) throw invalid("Failure rate must be between 0 and 1.");
    if (minutes < 0 || minutes > 60) throw invalid("Chaos can run for at most 60 minutes.");
    const value = { failureRate, corruptSignatures, expiresAt: Date.now() + minutes * 60_000 };
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", "chaos"))
      .unique();
    if (row) await ctx.db.patch(row._id, { value, updatedBy: ctx.user._id });
    else await ctx.db.insert("settings", { key: "chaos", value, updatedBy: ctx.user._id });
    await audit(ctx, {
      actor: ctx.user,
      action: minutes > 0 ? "ops.chaos_enabled" : "ops.chaos_disabled",
      targetType: "settings",
      targetId: "chaos",
      details: { failureRate, corruptSignatures, minutes },
    });
    return null;
  },
});

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export const auditLog = adminQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    authorize(policy.viewAuditLog(ctx.actor));
    const page = await ctx.db.query("auditLog").withIndex("by_seq").order("desc").paginate(paginationOpts);
    return {
      ...page,
      page: await Promise.all(
        page.page.map(async (e) => ({
          seq: e.seq,
          at: e.at,
          action: e.action,
          actor: e.actorId ? publicName(await ctx.db.get(e.actorId)) : "system",
          actorRole: e.actorRole,
          targetType: e.targetType,
          targetId: e.targetId,
          details: e.details ?? null,
          hash: e.hash,
          prevHash: e.prevHash,
        })),
      ),
    };
  },
});

/** One query can only read so many rows. Past this, `truncated` says the check was partial. */
const MAX_VERIFIED_ENTRIES = 10_000;

export const verifyAudit = adminQuery({
  args: {},
  handler: async (ctx) => {
    authorize(policy.viewAuditLog(ctx.actor));
    const entries = await ctx.db.query("auditLog").withIndex("by_seq").order("asc").take(MAX_VERIFIED_ENTRIES + 1);
    const truncated = entries.length > MAX_VERIFIED_ENTRIES;
    return { ...verifyChain(entries.slice(0, MAX_VERIFIED_ENTRIES)), truncated, verifiedAt: Date.now() };
  },
});
