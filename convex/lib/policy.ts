import type { LoanStatus, Role } from "./domain";

/**
 * Authorization policy — the single source of truth for "who may do what".
 *
 * Pure functions over plain data, no database access, so they are trivially
 * unit-tested: tests/policy.test.ts pins the full permission matrix (the table
 * in README.md mirrors it), so a rule can't change without a failing test.
 *
 * Principles
 * - Deny by default: every action has an explicit rule.
 * - Least privilege: admins moderate (remove listings, view loans, grant the
 *   Trusted Lender badge) but cannot act *as* a user — an admin cannot approve
 *   a loan on someone else's tool or edit someone else's listing.
 * - Admins can appoint co-admins (audited), but *removing* an admin is not an
 *   app action: it takes a deploy key (`npx convex run users:setRole`), so a
 *   hijacked admin session can't lock the others out.
 */

export type Actor = { id: string; role: Role };
export type ToolRef = { ownerId: string; status: "active" | "removed" };
export type LoanRef = { ownerId: string; borrowerId: string; status: LoanStatus };

const isAdmin = (a: Actor) => a.role === "admin";
const isParticipant = (a: Actor, l: LoanRef) => l.ownerId === a.id || l.borrowerId === a.id;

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
  // The request note and the decision note: admins see that a loan exists, not what was written on it.
  readNotes: (a: Actor, l: LoanRef) => isParticipant(a, l),
  // The thread is private to the two people on the loan: admins can't read it.
  readMessages: (a: Actor, l: LoanRef) => isParticipant(a, l),
  sendMessage: (a: Actor, l: LoanRef) =>
    isParticipant(a, l) && (l.status === "pending" || l.status === "approved"),
  // Pickup address/instructions: the owner, and a borrower once approved.
  viewPickupNote: (a: Actor, l: LoanRef) =>
    l.ownerId === a.id || (l.borrowerId === a.id && l.status === "approved"),

  // --- community ----------------------------------------------------------
  report: (a: Actor, targetOwnerId: string) => targetOwnerId !== a.id,
  reviewMembers: (a: Actor) => isAdmin(a),
  // Admins can't suspend themselves or other admins (that takes a deploy key).
  suspendMember: (a: Actor, target: { id: string; role: Role }) =>
    isAdmin(a) && target.id !== a.id && target.role !== "admin",
  /** Admins can appoint co-admins. Removing one takes a deploy key, so no admin can lock the others out. */
  appointAdmin: (a: Actor, target: { id: string; role: Role }) =>
    isAdmin(a) && target.id !== a.id && target.role !== "admin",
  configureCommunity: (a: Actor) => isAdmin(a),
  handleReports: (a: Actor) => isAdmin(a),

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
