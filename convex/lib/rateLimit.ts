import type { MutationCtx } from "../_generated/server";
import { appError } from "./errors";

/**
 * Fixed-window rate limiter backed by a table. Convex mutations are
 * serializable, so the read-check-write below is race-free.
 */
const HOUR = 60 * 60 * 1000;
export const RATE_LIMITS = {
  createTool: { max: 10, windowMs: HOUR },
  requestLoan: { max: 15, windowMs: HOUR },
  sendMessage: { max: 40, windowMs: HOUR },
  uploadPhoto: { max: 30, windowMs: HOUR },
  report: { max: 10, windowMs: 24 * HOUR },
  joinAttempt: { max: 10, windowMs: HOUR },
  exportData: { max: 5, windowMs: HOUR },
  changeSettings: { max: 60, windowMs: HOUR },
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
