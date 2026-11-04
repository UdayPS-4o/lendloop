import type { LoanStatus, Role } from "./domain";

/**
 * Authorization policy — the single source of truth for "who may do what".
 *
 * Pure functions over plain data, no database access, so they are trivially
 * unit-tested and the permission matrix in docs/PERMISSIONS.md is generated
 * from this file (scripts/gen-permissions.ts) and cannot drift from the code.
 *
 * Principles
 * - Deny by default: every action has an explicit rule.
 * - Least privilege: admins moderate (remove listings, view loans, grant the
 *   Trusted Lender badge) but cannot act *as* a user — an admin cannot approve
 *   a loan on someone else's tool or edit someone else's listing.
 * - Role changes are not an app action at all: they require a deploy key
 *   (`npx convex run users:setRole`), so no UI bug can escalate privileges.
 */

export type Actor = { id: string; role: Role };
export type ToolRef = { ownerId: string; status: "active" | "removed" };
export type LoanRef = { ownerId: string; borrowerId: string; status: LoanStatus };

const isAdmin = (a: Actor) => a.role === "admin";

export const policy = {
  // --- listings -----------------------------------------------------------
  createTool: (_a: Actor) => true,
  updateTool: (a: Actor, t: ToolRef) => t.ownerId === a.id && t.status === "active",
  deleteTool: (a: Actor, t: ToolRef) => t.ownerId === a.id && t.status === "active",
  moderateRemoveTool: (a: Actor, t: ToolRef) => isAdmin(a) && t.status === "active",

  // --- borrowing ----------------------------------------------------------
  requestLoan: (a: Actor, t: ToolRef) => t.status === "active" && t.ownerId !== a.id,
  decideLoan: (a: Actor, l: LoanRef) => l.ownerId === a.id,
  markReturned: (a: Actor, l: LoanRef) => l.ownerId === a.id,
  cancelLoan: (a: Actor, l: LoanRef) => l.borrowerId === a.id,
  viewLoan: (a: Actor, l: LoanRef) =>
    l.ownerId === a.id || l.borrowerId === a.id || isAdmin(a),

  // --- administration -----------------------------------------------------
  viewAllLoans: (a: Actor) => isAdmin(a),
  listUsers: (a: Actor) => isAdmin(a),
  setTrustedLender: (a: Actor, targetUserId: string) =>
    isAdmin(a) && targetUserId !== a.id, // no self-badging
  viewOperations: (a: Actor) => isAdmin(a),
  replayDelivery: (a: Actor) => isAdmin(a),
  configureChaos: (a: Actor) => isAdmin(a),
  viewAuditLog: (a: Actor) => isAdmin(a),
} as const;

export type PolicyAction = keyof typeof policy;
