import type { MutationCtx } from "../_generated/server";

/**
 * Operational alerts shown in the admin control room. One open alert per
 * kind; re-raising bumps lastSeenAt instead of creating duplicates.
 * In production these would also page via Datadog/PagerDuty (docs/PRODUCTION.md).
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
  if (open) await ctx.db.patch(open._id, { lastSeenAt: now, message });
  else await ctx.db.insert("alerts", { kind, message, openedAt: now, lastSeenAt: now });
}

export async function resolveAlert(ctx: MutationCtx, kind: AlertKind) {
  const open = await ctx.db
    .query("alerts")
    .withIndex("by_kind_open", (q) => q.eq("kind", kind).eq("resolvedAt", undefined))
    .collect();
  for (const a of open) await ctx.db.patch(a._id, { resolvedAt: Date.now() });
}
