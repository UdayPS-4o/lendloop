import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { LIMITS } from "./lib/domain";
import { appError, invalid, notFound } from "./lib/errors";
import { emitMemberEvent } from "./lib/events";
import { adminMutation, adminQuery, authorize, memberStatus } from "./lib/functions";
import { withdrawMember } from "./lib/membership";
import { maskEmail } from "./lib/people";
import { policy } from "./lib/policy";

/**
 * Membership administration: the join queue, suspension and reinstatement.
 *
 *   new ──join──▶ pending ──approve──▶ active ──suspend──▶ suspended
 *    │              └──reject──▶ rejected      ▲              │
 *    └──join (open policy / invite)──▶ active  └──reinstate───┘
 *
 * Suspension is reversible and keeps history; it takes the member's listings
 * off the board and cancels their requests that haven't started. Admins can't
 * suspend themselves or other admins, or demote anyone — that takes a deploy
 * key — but they can appoint co-admins.
 */

function cleanReason(reason: string | undefined, required: boolean) {
  const value = reason?.trim().replace(/\s+/g, " ");
  if (!value) {
    if (required) throw invalid("Add a short reason — it's shown to the member and kept in the audit log.");
    return undefined;
  }
  if (value.length > LIMITS.statusReason.max) throw invalid(`Keep the reason under ${LIMITS.statusReason.max} characters.`);
  return value;
}

/** Everyone waiting for approval, oldest first. */
export const queue = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.union(v.string(), v.null()),
      area: v.union(v.string(), v.null()),
      note: v.union(v.string(), v.null()),
      requestedAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    authorize(policy.reviewMembers(ctx.actor));
    const pending = await ctx.db
      .query("users")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .take(200);
    return pending
      .map((u) => ({
        _id: u._id,
        // Full name so the admin can recognise a neighbour; still a masked email.
        name: u.name,
        email: maskEmail(u.email),
        area: u.area ?? null,
        note: u.joinNote ?? null,
        requestedAt: u.joinRequestedAt ?? u._creationTime,
      }))
      .sort((a, b) => a.requestedAt - b.requestedAt);
  },
});

async function loadTarget(ctx: QueryCtx, userId: Id<"users">) {
  const target = await ctx.db.get(userId);
  if (!target) throw notFound("Member");
  return target;
}

export const approve = adminMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    authorize(policy.reviewMembers(ctx.actor));
    const target = await loadTarget(ctx, userId);
    const status = memberStatus(target);
    if (status === "active") return null; // another admin got there first
    if (status !== "pending") throw appError("INVALID_TRANSITION", `This person is ${status}, not waiting for approval.`);
    const now = Date.now();
    await ctx.db.patch(userId, { status: "active", memberSince: now, statusChangedBy: ctx.user._id, statusReason: undefined });
    await audit(ctx, { actor: ctx.user, action: "member.approved", targetType: "user", targetId: userId });
    await emitMemberEvent(ctx, { type: "member.approved", recipientId: userId, actorId: ctx.user._id });
    return null;
  },
});

export const reject = adminMutation({
  args: { userId: v.id("users"), reason: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { userId, reason }) => {
    authorize(policy.reviewMembers(ctx.actor));
    const target = await loadTarget(ctx, userId);
    const status = memberStatus(target);
    if (status !== "pending") throw appError("INVALID_TRANSITION", `This person is ${status}, not waiting for approval.`);
    await ctx.db.patch(userId, {
      status: "rejected",
      statusChangedBy: ctx.user._id,
      statusReason: cleanReason(reason, false),
      // Their note was only for the admins deciding; it has no use now.
      joinNote: undefined,
    });
    await audit(ctx, { actor: ctx.user, action: "member.rejected", targetType: "user", targetId: userId });
    return null;
  },
});

export const suspend = adminMutation({
  args: { userId: v.id("users"), reason: v.string() },
  returns: v.object({ listingsRemoved: v.number(), requestsCancelled: v.number() }),
  handler: async (ctx, { userId, reason }) => {
    const target = await loadTarget(ctx, userId);
    authorize(
      policy.suspendMember(ctx.actor, { id: target._id, role: target.role }),
      target._id === ctx.user._id ? "You can't suspend yourself." : "Admins can't suspend other admins.",
    );
    if (memberStatus(target) !== "active") throw appError("INVALID_TRANSITION", "Only active members can be suspended.");
    const why = cleanReason(reason, true)!;
    const result = await withdrawMember(ctx, target, ctx.user, "Lender's membership was suspended");
    await ctx.db.patch(userId, { status: "suspended", statusChangedBy: ctx.user._id, statusReason: why });
    await audit(ctx, { actor: ctx.user, action: "member.suspended", targetType: "user", targetId: userId, details: result });
    return result;
  },
});

export const reinstate = adminMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    authorize(policy.reviewMembers(ctx.actor));
    const target = await loadTarget(ctx, userId);
    const status = memberStatus(target);
    if (status !== "suspended" && status !== "rejected") {
      throw appError("INVALID_TRANSITION", `This person is ${status}; there's nothing to reinstate.`);
    }
    await ctx.db.patch(userId, {
      status: "active",
      memberSince: target.memberSince ?? Date.now(),
      statusChangedBy: ctx.user._id,
      statusReason: undefined,
    });
    await audit(ctx, { actor: ctx.user, action: "member.reinstated", targetType: "user", targetId: userId, details: { from: status } });
    if (status === "rejected") await emitMemberEvent(ctx, { type: "member.approved", recipientId: userId, actorId: ctx.user._id });
    return null;
  },
});

/** Appoint a co-admin. One-way from the app: stepping someone down takes a deploy key. */
export const makeAdmin = adminMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const target = await loadTarget(ctx, userId);
    authorize(policy.appointAdmin(ctx.actor, { id: target._id, role: target.role }), target._id === ctx.user._id ? "You're already an admin." : "They're already an admin.");
    if (memberStatus(target) !== "active") throw appError("INVALID_TRANSITION", "Only active members can be made admins.");
    await ctx.db.patch(userId, { role: "admin" });
    await audit(ctx, { actor: ctx.user, action: "user.role_changed", targetType: "user", targetId: userId, details: { from: target.role, to: "admin", via: "admin" } });
    return null;
  },
});

/** What needs an admin's attention, for the nav badge. */
export const attention = adminQuery({
  args: {},
  returns: v.object({ pendingMembers: v.number(), openReports: v.number() }),
  handler: async (ctx) => {
    authorize(policy.reviewMembers(ctx.actor));
    const [pending, reports] = await Promise.all([
      ctx.db.query("users").withIndex("by_status", (q) => q.eq("status", "pending")).take(100),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "open")).take(100),
    ]);
    return { pendingMembers: pending.length, openReports: reports.length };
  },
});
