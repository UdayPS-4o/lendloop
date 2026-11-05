import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { raiseAlert } from "./lib/alerts";
import { getChaos } from "./lib/chaos";
import { buildLoanEventPayload, type LoanEventPayload } from "./lib/events";
import { N8N_PATHS, n8nAuthHeaders, n8nUrl } from "./lib/n8n";
import { AUDIENCES, parseKeyring, SIGNATURE_HEADER, signRequest } from "./lib/signing";

/**
 * Outbox delivery: Convex → n8n.
 *
 *  pending ─claim─▶ delivering ─2xx─▶ delivered ─(n8n receipt)─▶ receiptAt set
 *                        │
 *                        ├─ retryable failure ─▶ retrying ─(backoff)─▶ claim …
 *                        └─ permanent / exhausted ─▶ dead  (alert + manual replay)
 *
 * Guarantees: at-least-once delivery (n8n dedupes on eventId → effectively
 * once), crash-safe (leases + sweeper), bounded (max attempts), observable
 * (every attempt recorded).
 */

// ~5s, 10s, 20s … capped at 15 min: roughly 20–35 minutes of retrying before a dead letter.
export const MAX_ATTEMPTS = 10;
const LEASE_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;
const RETRYABLE_4XX = new Set([408, 409, 425, 429]);

/** Exponential backoff with "equal jitter" (half fixed, half random): ~5s, 10s, 20s, 40s … capped at 15 min. */
export function backoffMs(attempt: number, random = Math.random()): number {
  const base = Math.min(5_000 * 2 ** (attempt - 1), 15 * 60_000);
  return Math.round(base / 2 + (base / 2) * random);
}

export function isPermanentFailure(statusCode: number | undefined): boolean {
  return statusCode !== undefined && statusCode >= 400 && statusCode < 500 && !RETRYABLE_4XX.has(statusCode);
}

export const claim = internalMutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get(outboxId);
    if (!row) return null;
    const now = Date.now();
    // Idempotent: a duplicate or stale schedule for this row is a no-op.
    if (row.status !== "pending" && row.status !== "retrying") return null;
    if (row.nextAttemptAt > now + 1_000) return null;

    const payload = await buildLoanEventPayload(ctx, row, process.env.APP_URL ?? "http://localhost:3000");
    if (!payload) {
      // The loan is gone, or the recipient opted out / left since this was queued.
      await ctx.db.patch(outboxId, { status: "skipped", lastError: "Nothing to send (recipient opted out or record removed)" });
      return null;
    }
    await ctx.db.patch(outboxId, {
      status: "delivering",
      attempts: row.attempts + 1,
      leaseUntil: now + LEASE_MS,
    });
    return {
      payload,
      attempt: row.attempts + 1,
      eventId: row.eventId,
      traceId: row.traceId,
      chaos: await getChaos(ctx),
    };
  },
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const claimed = await ctx.runMutation(internal.outbox.claim, { outboxId });
    if (!claimed) return;

    const started = Date.now();
    let statusCode: number | undefined;
    let error: string | undefined;
    let chaos = false;
    try {
      const result = await send(claimed.payload, claimed.traceId, claimed.chaos);
      statusCode = result.statusCode;
      chaos = result.chaos;
      if (statusCode < 200 || statusCode >= 300) error = `HTTP ${statusCode}: ${result.text.slice(0, 200)}`;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      chaos = error.startsWith("[chaos]");
    }
    await ctx.runMutation(internal.outbox.recordAttempt, {
      outboxId,
      ok: error === undefined,
      statusCode,
      error,
      latencyMs: Date.now() - started,
      chaos,
    });
  },
});

async function send(
  payload: LoanEventPayload,
  traceId: string,
  chaosConfig: { failureRate: number; corruptSignatures: boolean },
) {
  const url = n8nUrl(N8N_PATHS.loanEvents);
  if (!url) throw new Error("N8N_BASE_URL is not configured");
  const keyring = parseKeyring(process.env.N8N_EVENTS_SIGNING_KEYS);
  const body = JSON.stringify(payload);
  let signature = signRequest({ keyring, audience: AUDIENCES.n8nLoanEvents, body });
  let chaos = false;

  if (chaosConfig.failureRate > 0 && Math.random() < chaosConfig.failureRate) {
    throw new Error("[chaos] simulated network failure");
  }
  if (chaosConfig.corruptSignatures) {
    signature = signature.replace(/v1=[0-9a-f]{8}/, "v1=deadbeef");
    chaos = true;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...n8nAuthHeaders(),
        [SIGNATURE_HEADER]: signature,
        "idempotency-key": payload.eventId,
        "x-lendloop-event": payload.type,
        // W3C trace context so the n8n execution can be correlated with this event.
        traceparent: `00-${traceId}-${traceId.slice(0, 16)}-01`,
      },
      body,
      signal: controller.signal,
    });
    return { statusCode: res.status, text: await res.text(), chaos };
  } catch (e) {
    if (controller.signal.aborted) throw new Error(`Timed out after ${REQUEST_TIMEOUT_MS}ms`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const recordAttempt = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    ok: v.boolean(),
    statusCode: v.optional(v.number()),
    error: v.optional(v.string()),
    latencyMs: v.number(),
    chaos: v.boolean(),
  },
  handler: async (ctx, { outboxId, ok, statusCode, error, latencyMs, chaos }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.status !== "delivering") return;
    await ctx.db.insert("deliveryAttempts", {
      outboxId,
      attempt: row.attempts,
      ok,
      statusCode,
      latencyMs,
      error,
      chaos: chaos || undefined,
    });
    const now = Date.now();
    if (ok) {
      await ctx.db.patch(outboxId, {
        status: "delivered",
        deliveredAt: now,
        lastStatusCode: statusCode,
        lastError: undefined,
        leaseUntil: undefined,
      });
      return;
    }
    if (isPermanentFailure(statusCode) || row.attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch(outboxId, {
        status: "dead",
        lastStatusCode: statusCode,
        lastError: error,
        leaseUntil: undefined,
      });
      await raiseAlert(
        ctx,
        "outbox_dead_letter",
        `Notification ${row.type} could not be delivered after ${row.attempts} attempt(s): ${error ?? "unknown error"}`,
      );
      return;
    }
    const delay = backoffMs(row.attempts);
    await ctx.db.patch(outboxId, {
      status: "retrying",
      nextAttemptAt: now + delay,
      lastStatusCode: statusCode,
      lastError: error,
      leaseUntil: undefined,
    });
    await ctx.scheduler.runAfter(delay, internal.outbox.deliver, { outboxId });
  },
});

/**
 * Safety net (cron, every minute). Convex actions are at-most-once: if an
 * action dies mid-flight its row stays "delivering". Expired leases go back
 * to "retrying", and anything overdue gets re-scheduled.
 */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stuck = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "delivering"))
      .take(100);
    let rescheduled = 0;
    for (const row of stuck) {
      if ((row.leaseUntil ?? 0) > now) continue;
      await ctx.db.patch(row._id, { status: "retrying", nextAttemptAt: now, leaseUntil: undefined, lastError: "Delivery lease expired" });
      await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId: row._id });
      rescheduled++;
    }
    for (const status of ["pending", "retrying"] as const) {
      const due = await ctx.db
        .query("outbox")
        .withIndex("by_status_next", (q) => q.eq("status", status).lt("nextAttemptAt", now - 120_000))
        .take(100);
      for (const row of due) {
        await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId: row._id });
        rescheduled++;
      }
    }
    return { rescheduled };
  },
});
