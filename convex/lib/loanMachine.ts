import type { LoanStatus } from "./domain";

/**
 * Loan lifecycle as an explicit state machine. Any transition not listed
 * here is rejected, regardless of who asks.
 *
 *   pending ──approve──▶ approved ──markReturned──▶ returned
 *      │  └──decline──▶ declined        │
 *      └────cancel────▶ cancelled ◀─cancel (before start)
 */
export type LoanAction = "approve" | "decline" | "cancel" | "markReturned";

const TRANSITIONS: Record<LoanStatus, Partial<Record<LoanAction, LoanStatus>>> = {
  pending: { approve: "approved", decline: "declined", cancel: "cancelled" },
  approved: { markReturned: "returned", cancel: "cancelled" },
  declined: {},
  cancelled: {},
  returned: {},
};

export function nextStatus(from: LoanStatus, action: LoanAction): LoanStatus | null {
  return TRANSITIONS[from][action] ?? null;
}

export function allowedActions(from: LoanStatus): LoanAction[] {
  return Object.keys(TRANSITIONS[from]) as LoanAction[];
}

export const TERMINAL: ReadonlySet<LoanStatus> = new Set(["declined", "cancelled", "returned"]);
