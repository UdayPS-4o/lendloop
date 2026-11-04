import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { todayUtc } from "./dates";
import { LIMITS } from "./domain";
import { invalid } from "./errors";
import { emitLoanEvent } from "./events";

/** Normalise and validate listing text fields. Never trust client-side checks. */
export function cleanToolInput(input: { name: string; description: string }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const description = input.description.trim();
  if (name.length < LIMITS.toolName.min || name.length > LIMITS.toolName.max) {
    throw invalid(`Name must be ${LIMITS.toolName.min}–${LIMITS.toolName.max} characters.`);
  }
  if (description.length < LIMITS.description.min || description.length > LIMITS.description.max) {
    throw invalid(
      `Description must be ${LIMITS.description.min}–${LIMITS.description.max} characters.`,
    );
  }
  return { name, description };
}

/**
 * Take a listing off the board (owner delete or admin moderation).
 * Soft delete: loan history and the audit trail keep referring to it.
 *
 * Side effects, all in the same transaction:
 * - pending requests are declined, borrowers notified
 * - approved loans that haven't started are cancelled, borrowers notified
 * - a loan currently out stays open so the lender can still mark it returned
 */
export async function retireTool(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  actor: Doc<"users">,
  reason: string,
) {
  const now = Date.now();
  const today = todayUtc(now);
  await ctx.db.patch(tool._id, {
    status: "removed",
    removedBy: actor._id,
    removedReason: reason,
    updatedAt: now,
  });

  const affected = await Promise.all(
    (["pending", "approved"] as const).map((status) =>
      ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", status))
        .collect(),
    ),
  );
  for (const loan of affected.flat()) {
    if (loan.status === "approved" && loan.startDate <= today) continue;
    const nextStatus = loan.status === "pending" ? "declined" : "cancelled";
    await ctx.db.patch(loan._id, {
      status: nextStatus,
      decisionNote: "This listing is no longer available.",
      ...(nextStatus === "declined" ? { decidedAt: now } : { cancelledAt: now }),
      updatedAt: now,
    });
    const updated = (await ctx.db.get(loan._id))!;
    await emitLoanEvent(ctx, {
      type: nextStatus === "declined" ? "loan.declined" : "loan.cancelled",
      loan: updated,
      recipientId: loan.borrowerId,
      actorId: actor._id,
    });
  }
  return affected.flat().length;
}
