import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { localToday } from "./dates";
import { LIMITS } from "./domain";
import { invalid } from "./errors";
import { emitLoanEvent } from "./events";

/** Normalise and validate listing text fields. Never trust client-side checks. */
export function cleanToolInput(input: { name: string; description: string; pickupNote?: string }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const description = input.description.trim();
  const pickupNote = input.pickupNote?.trim() || undefined;
  if (pickupNote && pickupNote.length > LIMITS.pickupNote.max) {
    throw invalid(`Keep pickup details under ${LIMITS.pickupNote.max} characters.`);
  }
  if (name.length < LIMITS.toolName.min || name.length > LIMITS.toolName.max) {
    throw invalid(`Name must be ${LIMITS.toolName.min}–${LIMITS.toolName.max} characters.`);
  }
  if (description.length < LIMITS.description.min || description.length > LIMITS.description.max) {
    throw invalid(
      `Description must be ${LIMITS.description.min}–${LIMITS.description.max} characters.`,
    );
  }
  return { name, description, pickupNote };
}

/**
 * Take a listing off the board (owner delete or admin moderation).
 * Soft delete: loan history and the audit trail keep referring to it.
 *
 * Side effects, all in the same transaction:
 * - pending requests are declined, borrowers notified
 * - approved loans that haven't started are cancelled, borrowers notified
 * - a loan currently out stays open so the lender can still mark it returned
 *
 * Returns how many requests and loans were closed (and their borrowers notified).
 */
export async function retireTool(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  actor: Doc<"users">,
  reason: string,
) {
  const now = Date.now();
  const today = localToday(now);
  // Data minimisation: the photo and pickup note have no use once it's off the board.
  if (tool.photoId) await ctx.storage.delete(tool.photoId);
  await ctx.db.patch(tool._id, {
    status: "removed",
    removedBy: actor._id,
    removedReason: reason,
    photoId: undefined,
    pickupNote: undefined,
    updatedAt: now,
  });

  const open = await Promise.all(
    (["pending", "approved"] as const).map((status) =>
      ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", status))
        .collect(),
    ),
  );
  let closed = 0;
  for (const loan of open.flat()) {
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
    closed++;
  }
  return closed;
}
