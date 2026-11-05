import { internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";

/**
 * Operational alerts shown in the admin control room. One open alert per
 * kind; re-raising bumps lastSeenAt instead of creating duplicates.
 *
 * A newly opened alert is also posted to the community's chat when
 * ALERT_WEBHOOK_URL (a Slack or Discord incoming webhook) is set. That post
 * goes out from Convex, not n8n, so "n8n has gone quiet" still reaches a
 * person when n8n is the thing that's down.
 */
export type AlertKind =
  | "outbox_dead_letter"
  | "reminder_workflow_silent"
  | "reminder_lease_expired"
  | "missing_receipts"
  | "signature_failures"
  | "workflow_failure";

export async function raiseAlert(ctx: MutationCtx, kind: AlertKind, message: string) {
  const open = await ctx.db
    .query("alerts")
    .withIndex("by_kind_open", (q) => q.eq("kind", kind).eq("resolvedAt", undefined))
    .first();
  const now = Date.now();
  if (open) {
    await ctx.db.patch(open._id, { lastSeenAt: now, message });
    return;
  }
  await ctx.db.insert("alerts", { kind, message, openedAt: now, lastSeenAt: now });
  // n8n's error workflow posts its own failures to the same chat; don't say it twice.
  if (kind !== "workflow_failure" && alertWebhookUrl()) {
    await ctx.scheduler.runAfter(0, internal.alertActions.postToChat, { kind, message });
  }
}

/** The chat webhook for alerts, if one is configured (https only). */
export function alertWebhookUrl(): string | null {
  const raw = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

export async function resolveAlert(ctx: MutationCtx, kind: AlertKind) {
  const open = await ctx.db
    .query("alerts")
    .withIndex("by_kind_open", (q) => q.eq("kind", kind).eq("resolvedAt", undefined))
    .collect();
  for (const a of open) await ctx.db.patch(a._id, { resolvedAt: Date.now() });
}
