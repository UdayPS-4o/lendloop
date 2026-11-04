import type { MutationCtx } from "../_generated/server";
import { appError } from "./errors";

/**
 * Fixed-window rate limiter backed by a table. Convex mutations are
 * serializable, so the read-check-write below is race-free.
 */
export const RATE_LIMITS = {
  createTool: { max: 10, windowMs: 60 * 60 * 1000 },
  requestLoan: { max: 15, windowMs: 60 * 60 * 1000 },
  aiPlanner: { max: 8, windowMs: 60 * 60 * 1000 },
} as const;

export async function enforceRateLimit(
  ctx: MutationCtx,
  name: keyof typeof RATE_LIMITS,
  subject: string,
) {
  const { max, windowMs } = RATE_LIMITS[name];
  const key = `${name}:${subject}`;
  const now = Date.now();
  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (!row || now - row.windowStart >= windowMs) {
    if (row) await ctx.db.patch(row._id, { windowStart: now, count: 1 });
    else await ctx.db.insert("rateLimits", { key, windowStart: now, count: 1 });
    return;
  }
  if (row.count >= max) {
    const minutes = Math.ceil((row.windowStart + windowMs - now) / 60_000);
    throw appError("RATE_LIMITED", `Slow down a little — try again in ${minutes} min.`);
  }
  await ctx.db.patch(row._id, { count: row.count + 1 });
}
