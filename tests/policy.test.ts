import { describe, expect, it } from "vitest";
import { allowedActions, nextStatus, TERMINAL } from "../convex/lib/loanMachine";
import { type Actor, policy } from "../convex/lib/policy";

const alice: Actor = { id: "alice", role: "user" };
const bob: Actor = { id: "bob", role: "user" };
const admin: Actor = { id: "root", role: "admin" };
const tool = { ownerId: "alice", status: "active" as const };
const loan = { ownerId: "alice", borrowerId: "bob", status: "pending" as const };

describe("permission matrix", () => {
  // [action, actor, expected] — the table the docs are generated from.
  const cases: [string, () => boolean, boolean][] = [
    ["owner edits own listing", () => policy.updateTool(alice, tool), true],
    ["other user edits listing", () => policy.updateTool(bob, tool), false],
    ["admin edits someone's listing", () => policy.updateTool(admin, tool), false],
    ["admin moderates (removes) a listing", () => policy.moderateRemoveTool(admin, tool), true],
    ["user moderates a listing", () => policy.moderateRemoveTool(bob, tool), false],
    ["owner decides a request", () => policy.decideLoan(alice, loan), true],
    ["borrower decides own request", () => policy.decideLoan(bob, loan), false],
    ["admin decides on owner's behalf", () => policy.decideLoan(admin, loan), false],
    ["borrower cancels", () => policy.cancelLoan(bob, loan), true],
    ["owner cancels borrower's request", () => policy.cancelLoan(alice, loan), false],
    ["owner marks returned", () => policy.markReturned(alice, loan), true],
    ["borrower marks returned", () => policy.markReturned(bob, loan), false],
    ["admin views all loans", () => policy.viewAllLoans(admin), true],
    ["user views all loans", () => policy.viewAllLoans(bob), false],
    ["admin badges someone else", () => policy.setTrustedLender(admin, "alice"), true],
    ["admin badges themself", () => policy.setTrustedLender(admin, "root"), false],
    ["user badges anyone", () => policy.setTrustedLender(bob, "alice"), false],
    ["user borrows own tool", () => policy.requestLoan(alice, tool), false],
    ["user borrows someone's tool", () => policy.requestLoan(bob, tool), true],
    ["user opens control room", () => policy.viewOperations(bob), false],
  ];
  it.each(cases)("%s → %s", (_name, check, expected) => {
    expect(check()).toBe(expected);
  });
});

describe("loan state machine", () => {
  it("allows only the documented transitions", () => {
    expect(nextStatus("pending", "approve")).toBe("approved");
    expect(nextStatus("pending", "decline")).toBe("declined");
    expect(nextStatus("pending", "cancel")).toBe("cancelled");
    expect(nextStatus("approved", "markReturned")).toBe("returned");
    expect(nextStatus("approved", "cancel")).toBe("cancelled");
    expect(nextStatus("pending", "markReturned")).toBeNull();
    expect(nextStatus("approved", "approve")).toBeNull();
  });
  it("has no way out of terminal states", () => {
    for (const status of TERMINAL) expect(allowedActions(status)).toEqual([]);
  });
});
