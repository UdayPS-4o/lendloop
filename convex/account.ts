import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { audit } from "./lib/audit";
import { conflict } from "./lib/errors";
import { memberStatus, viewerMutation } from "./lib/functions";
import { openLoansBlockingExit, withdrawMember } from "./lib/membership";
import { publicName } from "./lib/people";
import { enforceRateLimit } from "./lib/rateLimit";

/**
 * Your data, your call: download everything LendLoop holds about you, or
 * delete your account. Available to anyone signed in, whatever their
 * membership status (someone rejected can still erase themselves).
 */

/** A mutation (not a query) so it can be rate-limited and audited. */
export const exportData = viewerMutation({
  args: {},
  returns: v.any(),
  handler: async (ctx) => {
    await enforceRateLimit(ctx, "exportData", ctx.user._id);
    const u = ctx.user;
    const [tools, borrowed, lent, messages, reports] = await Promise.all([
      ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", u._id)).collect(),
      ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", u._id)).collect(),
      ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", u._id)).collect(),
      ctx.db.query("loanMessages").withIndex("by_author", (q) => q.eq("authorId", u._id)).collect(),
      ctx.db.query("reports").withIndex("by_reporter", (q) => q.eq("reporterId", u._id)).collect(),
    ]);
    const toolName = new Map<string, string>();
    const nameOf = async (id: (typeof borrowed)[number]["toolId"]) => {
      if (!toolName.has(id)) toolName.set(id, (await ctx.db.get(id))?.name ?? "Removed tool");
      return toolName.get(id)!;
    };
    const loan = async (l: (typeof borrowed)[number], role: "borrower" | "lender") => ({
      id: l._id,
      role,
      tool: await nameOf(l.toolId),
      with: publicName(await ctx.db.get(role === "borrower" ? l.ownerId : l.borrowerId)),
      startDate: l.startDate,
      endDate: l.endDate,
      status: l.status,
      requestedAt: new Date(l._creationTime).toISOString(),
      yourMessage: role === "borrower" ? (l.message ?? null) : null,
      yourNote: role === "lender" ? (l.decisionNote ?? null) : null,
    });
    await audit(ctx, { actor: u, action: "user.exported_data", targetType: "user", targetId: u._id });
    return {
      exportedAt: new Date().toISOString(),
      profile: {
        name: u.name,
        email: u.email ?? null,
        area: u.area ?? null,
        role: u.role,
        membership: memberStatus(u),
        memberSince: u.memberSince ? new Date(u.memberSince).toISOString() : null,
        guidelinesAcceptedAt: u.guidelinesAcceptedAt ? new Date(u.guidelinesAcceptedAt).toISOString() : null,
        trustedLender: u.trustedLender,
        notifications: u.notify ?? null,
        joinNote: u.joinNote ?? null,
      },
      listings: tools.map((t) => ({
        id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        pickupNote: t.pickupNote ?? null,
        status: t.status,
        listedAt: new Date(t._creationTime).toISOString(),
      })),
      loans: [
        ...(await Promise.all(borrowed.map((l) => loan(l, "borrower")))),
        ...(await Promise.all(lent.map((l) => loan(l, "lender")))),
      ],
      messages: messages.map((m) => ({ loanId: m.loanId, at: new Date(m._creationTime).toISOString(), body: m.body })),
      reportsYouFiled: reports.map((r) => ({ about: r.targetType, reason: r.reason, note: r.note ?? null, status: r.status })),
    };
  },
});

/**
 * Delete my account.
 *
 * - Blocked while suspended: deleting and signing up again would otherwise
 *   shake off the suspension. An organiser can still erase the account.
 * - Blocked while a tool is physically out (either direction): settle first.
 * - Listings come off the board; requests that haven't started are cancelled
 *   and the other side is told.
 * - Personal data is erased (name, email, area, photo, messages you wrote,
 *   notes on your reports). Loan rows stay so the *other* person's history is
 *   intact; they now show "Former neighbour".
 * - The audit log keeps the event with ids only (no PII ever lives there).
 * - If CLERK_SECRET_KEY is set on the deployment, the sign-in account is
 *   deleted too; otherwise signing in again starts a brand-new, empty account.
 */
export const deleteAccount = viewerMutation({
  args: { confirm: v.literal("DELETE") },
  returns: v.null(),
  handler: async (ctx) => {
    const user = ctx.user;
    if (memberStatus(user) === "suspended") throw conflict("Your account is suspended, so it can't be deleted here. Contact the organisers and they'll sort it out.");
    const blocking = await openLoansBlockingExit(ctx, user);
    if (blocking.borrowedOut > 0) {
      throw conflict(`You still have ${blocking.borrowedOut === 1 ? "a tool" : `${blocking.borrowedOut} tools`} on loan. Return ${blocking.borrowedOut === 1 ? "it" : "them"} first.`);
    }
    if (blocking.lentOut > 0) {
      throw conflict(`${blocking.lentOut === 1 ? "One of your tools is" : `${blocking.lentOut} of your tools are`} out on loan. Mark ${blocking.lentOut === 1 ? "it" : "them"} returned first.`);
    }
    if (user.role === "admin") {
      const admins = (await ctx.db.query("users").withIndex("by_status", (q) => q.eq("status", "active")).collect()).filter(
        (u) => u.role === "admin" && u._id !== user._id,
      );
      if (admins.length === 0) throw conflict("You're the only admin. Make someone else an admin first, so the community isn't left without one.");
    }

    const withdrawn = await withdrawMember(ctx, user, user, "Lender left the community");

    const mine = await ctx.db.query("loanMessages").withIndex("by_author", (q) => q.eq("authorId", user._id)).collect();
    for (const m of mine) await ctx.db.delete(m._id);
    const filed = await ctx.db.query("reports").withIndex("by_reporter", (q) => q.eq("reporterId", user._id)).collect();
    for (const r of filed) if (r.note) await ctx.db.patch(r._id, { note: undefined });

    await audit(ctx, {
      actor: user,
      action: "user.deleted",
      targetType: "user",
      targetId: user._id,
      details: { ...withdrawn, messagesDeleted: mine.length },
    });
    await ctx.db.patch(user._id, {
      tokenIdentifier: `deleted:${user._id}`,
      name: "Former neighbour",
      email: undefined,
      imageUrl: undefined,
      area: undefined,
      joinNote: undefined,
      statusReason: undefined,
      role: "user",
      trustedLender: false,
      trustedAt: undefined,
      trustedBy: undefined,
      status: "left",
      notify: { requests: false, updates: false, messages: false, reminders: false },
    });

    const identity = await ctx.auth.getUserIdentity();
    if (identity?.subject && process.env.CLERK_SECRET_KEY) {
      await ctx.scheduler.runAfter(0, internal.account.deleteSignIn, { subject: identity.subject });
    }
    return null;
  },
});

/** Remove the Clerk user too, so no identity data is left behind. */
export const deleteSignIn = internalAction({
  args: { subject: v.string() },
  returns: v.null(),
  handler: async (_ctx, { subject }) => {
    const key = process.env.CLERK_SECRET_KEY;
    if (!key || !/^user_[A-Za-z0-9]+$/.test(subject)) return null;
    const res = await fetch(`https://api.clerk.com/v1/users/${subject}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok && res.status !== 404) throw new Error(`Clerk user deletion failed (${res.status})`);
    return null;
  },
});
