import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { OutboxEventType } from "./domain";
import { firstName } from "./people";

/**
 * Emit a domain event through the transactional outbox.
 *
 * Called from inside the same mutation that changes the loan, so the outbox
 * row and the scheduled delivery commit atomically with the state change:
 * no "loan approved but notification lost", no "notification for a change
 * that rolled back". Delivery itself happens in convex/outbox.ts.
 */
export async function emitLoanEvent(
  ctx: MutationCtx,
  args: {
    type: OutboxEventType;
    loan: Doc<"loans">;
    recipientId: Id<"users">;
    actorId?: Id<"users">;
  },
) {
  const eventId = crypto.randomUUID();
  const outboxId = await ctx.db.insert("outbox", {
    eventId,
    traceId: randomHex(16),
    type: args.type,
    loanId: args.loan._id,
    recipientId: args.recipientId,
    actorId: args.actorId,
    status: "pending",
    attempts: 0,
    nextAttemptAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
  return outboxId;
}

function randomHex(bytes: number) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The *entire* contract between LendLoop and n8n for loan notifications.
 *
 * Data minimisation rules:
 * - Only the recipient's first name and email. Never the counterparty's
 *   contact details, never phone numbers, never surnames.
 * - No free text (request messages, decline notes). Notifications are
 *   *pointers, not copies*: the email says what happened and links back into
 *   the app, where the details sit behind authentication.
 * - Built at send time from ids stored in the outbox, so PII is not duplicated
 *   into the outbox table and a user deleted before delivery is not contacted.
 */
export type LoanEventPayload = {
  version: 1;
  eventId: string;
  type: OutboxEventType;
  occurredAt: string;
  traceId: string;
  recipient: { firstName: string; email: string | null };
  actor: { firstName: string } | null;
  tool: { name: string };
  loan: { id: string; startDate: string; endDate: string; url: string };
};

export async function buildLoanEventPayload(
  ctx: QueryCtx,
  row: Doc<"outbox">,
  appUrl: string,
): Promise<LoanEventPayload | null> {
  const loan = await ctx.db.get(row.loanId);
  const recipient = await ctx.db.get(row.recipientId);
  if (!loan || !recipient) return null;
  const tool = await ctx.db.get(loan.toolId);
  const actor = row.actorId ? await ctx.db.get(row.actorId) : null;
  return {
    version: 1,
    eventId: row.eventId,
    type: row.type,
    occurredAt: new Date(row._creationTime).toISOString(),
    traceId: row.traceId,
    recipient: { firstName: firstName(recipient), email: recipient.email ?? null },
    actor: actor ? { firstName: firstName(actor) } : null,
    tool: { name: tool?.name ?? "a tool" },
    loan: {
      id: loan._id,
      startDate: loan.startDate,
      endDate: loan.endDate,
      url: `${appUrl.replace(/\/$/, "")}/loans/${loan._id}`,
    },
  };
}
