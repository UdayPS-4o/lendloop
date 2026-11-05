import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { audit } from "./lib/audit";
import { localToday } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { invalid, notFound } from "./lib/errors";
import { adminMutation, adminQuery, authorize, memberStatus } from "./lib/functions";
import { retireTool } from "./lib/listings";
import { maskEmail, publicName } from "./lib/people";
import { policy } from "./lib/policy";
import { vCategory, vLoanStatus, vMemberStatus } from "./lib/validators";

/**
 * Admin moderation surface. Note what is *not* here: approving/declining
 * other people's loans, editing their listings, or changing roles.
 */

export const loans = adminQuery({
  args: { status: v.optional(vLoanStatus), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { status, paginationOpts }) => {
    authorize(policy.viewAllLoans(ctx.actor));
    const page = status
      ? await ctx.db
          .query("loans")
          .withIndex("by_status_end", (q) => q.eq("status", status))
          .order("desc")
          .paginate(paginationOpts)
      : await ctx.db.query("loans").order("desc").paginate(paginationOpts);
    const today = localToday();
    return {
      ...page,
      page: await Promise.all(
        page.page.map(async (loan) => {
          const [tool, owner, borrower] = await Promise.all([
            ctx.db.get(loan.toolId),
            ctx.db.get(loan.ownerId),
            ctx.db.get(loan.borrowerId),
          ]);
          return {
            _id: loan._id,
            status: loan.status,
            startDate: loan.startDate,
            endDate: loan.endDate,
            createdAt: loan._creationTime,
            overdue: loan.status === "approved" && loan.endDate < today,
            toolName: tool?.name ?? "—",
            lender: publicName(owner),
            borrower: publicName(borrower),
            reminderCount: loan.reminderCount ?? 0,
          };
        }),
      ),
    };
  },
});

export const users = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.union(v.string(), v.null()),
      role: v.string(),
      status: vMemberStatus,
      statusReason: v.union(v.string(), v.null()),
      area: v.union(v.string(), v.null()),
      trustedLender: v.boolean(),
      joinedAt: v.number(),
      activeListings: v.number(),
      completedLoans: v.number(),
      isSelf: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    authorize(policy.listUsers(ctx.actor));
    const users = (await ctx.db.query("users").order("desc").take(500)).filter((u) => {
      const status = memberStatus(u);
      // The queue has its own page; people who left are gone.
      return status !== "new" && status !== "pending" && status !== "left";
    });
    return await Promise.all(
      users.map(async (u) => {
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_owner", (q) => q.eq("ownerId", u._id).eq("status", "active"))
          .collect();
        const lent = await ctx.db
          .query("loans")
          .withIndex("by_owner", (q) => q.eq("ownerId", u._id))
          .filter((q) => q.eq(q.field("status"), "returned"))
          .collect();
        return {
          _id: u._id,
          name: u.name,
          // Admins see a masked address: enough to recognise, not to harvest.
          email: maskEmail(u.email),
          role: u.role,
          status: memberStatus(u)!,
          statusReason: u.statusReason ?? null,
          area: u.area ?? null,
          trustedLender: u.trustedLender,
          joinedAt: u.memberSince ?? u._creationTime,
          activeListings: listings.length,
          completedLoans: lent.length,
          isSelf: u._id === ctx.user._id,
        };
      }),
    );
  },
});

export const listings = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: vCategory,
      description: v.string(),
      lender: v.string(),
      lenderTrusted: v.boolean(),
      createdAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    authorize(policy.viewAllLoans(ctx.actor));
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(500);
    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          description: t.description,
          lender: publicName(owner),
          lenderTrusted: owner?.trustedLender ?? false,
          createdAt: t._creationTime,
        };
      }),
    );
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    authorize(policy.setTrustedLender(ctx.actor, userId), "You can't change your own badge.");
    const target = await ctx.db.get(userId);
    if (!target) throw notFound("User");
    if (target.trustedLender === trusted) return null;
    await ctx.db.patch(userId, {
      trustedLender: trusted,
      trustedAt: trusted ? Date.now() : undefined,
      trustedBy: trusted ? ctx.user._id : undefined,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: trusted ? "user.trusted_granted" : "user.trusted_revoked",
      targetType: "user",
      targetId: userId,
    });
    return null;
  },
});

export const removeListing = adminMutation({
  args: { toolId: v.id("tools"), reason: v.string() },
  returns: v.object({ affectedRequests: v.number() }),
  handler: async (ctx, { toolId, reason }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool) throw notFound("Listing");
    authorize(policy.moderateRemoveTool(ctx.actor, tool), "That listing is already removed.");
    const why = reason.trim();
    if (why.length < LIMITS.removalReason.min || why.length > LIMITS.removalReason.max) {
      throw invalid(`Give a reason (${LIMITS.removalReason.min}–${LIMITS.removalReason.max} characters).`);
    }
    const affectedRequests = await retireTool(ctx, tool, ctx.user, why);
    await audit(ctx, {
      actor: ctx.user,
      action: "tool.moderated",
      targetType: "tool",
      targetId: toolId,
      details: { ownerId: tool.ownerId, affectedRequests },
    });
    return { affectedRequests };
  },
});
