import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { localToday } from "./dates";
import { emitLoanEvent } from "./events";
import { retireTool } from "./listings";

/**
 * Wind down someone's activity when they're suspended or leave:
 * - their listings come off the board (pending borrowers are told)
 * - their own requests that haven't started are cancelled (lenders are told)
 * Loans already in progress stay open in both directions, so tools still get
 * returned and marked returned.
 */
export async function withdrawMember(ctx: MutationCtx, user: Doc<"users">, actor: Doc<"users">, reason: string) {
  const today = localToday();
  const tools = await ctx.db
    .query("tools")
    .withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("status", "active"))
    .collect();
  for (const tool of tools) await retireTool(ctx, tool, actor, reason);

  const borrowing = await ctx.db
    .query("loans")
    .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
    .collect();
  let cancelled = 0;
  for (const loan of borrowing) {
    const notStarted = loan.status === "pending" || (loan.status === "approved" && loan.startDate > today);
    if (!notStarted) continue;
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "cancelled", cancelledAt: now, decisionNote: "The borrower is no longer a member.", updatedAt: now });
    await emitLoanEvent(ctx, { type: "loan.cancelled", loan: (await ctx.db.get(loan._id))!, recipientId: loan.ownerId, actorId: actor._id });
    cancelled++;
  }
  return { listingsRemoved: tools.length, requestsCancelled: cancelled };
}

/** Things that must be settled before someone can leave. */
export async function openLoansBlockingExit(ctx: MutationCtx, user: Doc<"users">) {
  const today = localToday();
  const asBorrower = await ctx.db
    .query("loans")
    .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
    .filter((q) => q.eq(q.field("status"), "approved"))
    .collect();
  const asOwner = await ctx.db
    .query("loans")
    .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
    .filter((q) => q.eq(q.field("status"), "approved"))
    .collect();
  return {
    borrowedOut: asBorrower.filter((l) => l.startDate <= today).length,
    lentOut: asOwner.filter((l) => l.startDate <= today).length,
  };
}
