import type { QueryCtx } from "../_generated/server";

/**
 * Failure injection for the outbound webhook path, toggled from the admin
 * control room. Lets you *watch* retries, backoff, dead-lettering and replay
 * happen instead of taking them on faith. Always time-boxed so it can't be
 * left on by accident.
 */
export type ChaosConfig = {
  failureRate: number; // 0..1 — simulated network failures before fetch
  corruptSignatures: boolean; // n8n must reject these with 401 → dead letter
  expiresAt: number;
};

export const NO_CHAOS: ChaosConfig = { failureRate: 0, corruptSignatures: false, expiresAt: 0 };

export async function getChaos(ctx: QueryCtx): Promise<ChaosConfig> {
  const row = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", "chaos"))
    .unique();
  const value = row?.value as ChaosConfig | undefined;
  if (!value || value.expiresAt < Date.now()) return NO_CHAOS;
  return value;
}
