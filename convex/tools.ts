import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { approvedLoans, computeAvailability } from "./lib/availability";
import { localToday } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { conflict, invalid, notFound } from "./lib/errors";
import { authorize, isActiveMember, userMutation, userQuery } from "./lib/functions";
import { cleanToolInput, retireTool } from "./lib/listings";
import { publicName } from "./lib/people";
import { policy } from "./lib/policy";
import { enforceRateLimit } from "./lib/rateLimit";
import { vCategory, vCondition } from "./lib/validators";

const vLender = v.object({ id: v.id("users"), name: v.string(), trusted: v.boolean(), area: v.union(v.string(), v.null()) });

function lenderOf(owner: Doc<"users"> | null, ownerId: Doc<"tools">["ownerId"]) {
  return { id: ownerId, name: publicName(owner), trusted: owner?.trustedLender ?? false, area: owner?.area ?? null };
}

async function photoUrl(ctx: QueryCtx, tool: Doc<"tools">) {
  return tool.photoId ? await ctx.storage.getUrl(tool.photoId) : null;
}

const vAvailability = v.union(
  v.object({
    status: v.literal("available"),
    nextBooking: v.union(v.null(), v.object({ startDate: v.string(), endDate: v.string() })),
  }),
  v.object({ status: v.literal("on_loan"), until: v.string(), overdue: v.boolean() }),
);

/**
 * PUBLIC (no auth). Read-only list of tools that are available right now.
 *
 * Exposes exactly two fields per tool — name and category. The `returns`
 * validator makes this a hard contract: if a future change accidentally adds
 * ownerId or a description to the object, Convex rejects the response instead
 * of leaking it. A test asserts the same thing.
 */
export const listPublic = query({
  args: {},
  returns: v.object({
    tools: v.array(v.object({ name: v.string(), category: vCategory })),
    onLoanCount: v.number(),
  }),
  handler: async (ctx) => {
    const today = localToday();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .take(200);
    const result: { name: string; category: Doc<"tools">["category"] }[] = [];
    let onLoanCount = 0;
    for (const tool of tools) {
      const availability = computeAvailability(await approvedLoans(ctx, tool._id), today);
      if (availability.status === "available") {
        result.push({ name: tool.name, category: tool.category });
      } else {
        onLoanCount++;
      }
    }
    return { tools: result, onLoanCount };
  },
});

/** Signed-in board: every active tool with availability, filterable. */
export const browse = userQuery({
  args: { category: v.optional(vCategory), search: v.optional(v.string()) },
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: vCategory,
      condition: vCondition,
      description: v.string(),
      photoUrl: v.union(v.string(), v.null()),
      lender: vLender,
      isMine: v.boolean(),
      availability: vAvailability,
    }),
  ),
  handler: async (ctx, { category, search }) => {
    const term = search?.trim().slice(0, 60);
    let tools: Doc<"tools">[];
    if (term) {
      tools = await ctx.db
        .query("tools")
        .withSearchIndex("search_name", (q) => {
          const base = q.search("name", term).eq("status", "active");
          return category ? base.eq("category", category) : base;
        })
        .take(100);
    } else if (category) {
      tools = await ctx.db
        .query("tools")
        .withIndex("by_status_category", (q) => q.eq("status", "active").eq("category", category))
        .order("desc")
        .take(200);
    } else {
      tools = await ctx.db
        .query("tools")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .order("desc")
        .take(200);
    }

    const today = localToday();
    const owners = new Map<string, Doc<"users"> | null>();
    for (const tool of tools) {
      if (!owners.has(tool.ownerId)) owners.set(tool.ownerId, await ctx.db.get(tool.ownerId));
    }
    // Belt and braces: suspension retires listings, but never show a
    // non-member's tool even if one slipped through.
    const visible = tools.filter((t) => isActiveMember(owners.get(t.ownerId)));
    return await Promise.all(
      visible.map(async (tool) => {
        const owner = owners.get(tool.ownerId) ?? null;
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          photoUrl: await photoUrl(ctx, tool),
          lender: lenderOf(owner, tool.ownerId),
          isMine: tool.ownerId === ctx.user._id,
          availability: computeAvailability(await approvedLoans(ctx, tool._id), today),
        };
      }),
    );
  },
});

/** Tool detail + booked date ranges (dates only, never who booked them). */
export const get = userQuery({
  args: { toolId: v.id("tools") },
  returns: v.object({
    _id: v.id("tools"),
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    photoUrl: v.union(v.string(), v.null()),
    /** Only for the owner (borrowers see it on an approved loan). */
    pickupNote: v.union(v.string(), v.null()),
    lender: vLender,
    isMine: v.boolean(),
    availability: vAvailability,
    bookedRanges: v.array(v.object({ startDate: v.string(), endDate: v.string() })),
    myOpenRequests: v.array(
      v.object({
        _id: v.id("loans"),
        status: v.string(),
        startDate: v.string(),
        endDate: v.string(),
      }),
    ),
  }),
  handler: async (ctx, { toolId }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.status !== "active") throw notFound("Tool");
    const owner = await ctx.db.get(tool.ownerId);
    if (!isActiveMember(owner)) throw notFound("Tool");
    const isMine = tool.ownerId === ctx.user._id;
    const approved = await approvedLoans(ctx, toolId);
    const today = localToday();
    const mine = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .filter((q) => q.eq(q.field("toolId"), toolId))
      .collect();
    return {
      _id: tool._id,
      name: tool.name,
      category: tool.category,
      condition: tool.condition,
      description: tool.description,
      photoUrl: await photoUrl(ctx, tool),
      pickupNote: isMine ? (tool.pickupNote ?? null) : null,
      lender: lenderOf(owner, tool.ownerId),
      isMine,
      availability: computeAvailability(approved, today),
      // Every approved-but-not-returned loan blocks its dates (incl. overdue).
      bookedRanges: approved
        .map((l) => ({ startDate: l.startDate, endDate: l.endDate }))
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      myOpenRequests: mine
        .filter((l) => l.status === "pending" || l.status === "approved")
        .map((l) => ({ _id: l._id, status: l.status, startDate: l.startDate, endDate: l.endDate })),
    };
  },
});

/** "My listings" with a quick summary of demand on each. */
export const mine = userQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: vCategory,
      condition: vCondition,
      description: v.string(),
      pickupNote: v.union(v.string(), v.null()),
      photoUrl: v.union(v.string(), v.null()),
      availability: vAvailability,
      pendingRequests: v.number(),
      upcomingLoans: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id).eq("status", "active"))
      .order("desc")
      .collect();
    const today = localToday();
    return await Promise.all(
      tools.map(async (tool) => {
        const approved = await approvedLoans(ctx, tool._id);
        const pending = await ctx.db
          .query("loans")
          .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
          .collect();
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          pickupNote: tool.pickupNote ?? null,
          photoUrl: await photoUrl(ctx, tool),
          availability: computeAvailability(approved, today),
          pendingRequests: pending.length,
          upcomingLoans: approved.filter((l) => l.startDate > today).length,
        };
      }),
    );
  },
});

export const create = userMutation({
  args: {
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    pickupNote: v.optional(v.string()),
  },
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    authorize(policy.createTool(ctx.actor));
    await enforceRateLimit(ctx, "createTool", ctx.user._id);
    const active = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id).eq("status", "active"))
      .take(LIMITS.maxActiveListingsPerUser + 1);
    if (active.length >= LIMITS.maxActiveListingsPerUser) {
      throw conflict(`You can have up to ${LIMITS.maxActiveListingsPerUser} active listings.`);
    }
    const clean = cleanToolInput(args);
    const toolId = await ctx.db.insert("tools", {
      ownerId: ctx.user._id,
      ...clean,
      category: args.category,
      condition: args.condition,
      status: "active",
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: ctx.user, action: "tool.created", targetType: "tool", targetId: toolId });
    return toolId;
  },
});

export const update = userMutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    pickupNote: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    const tool = await ctx.db.get(toolId);
    // Same error for "missing" and "not yours" so ids can't be probed.
    if (!tool || !policy.updateTool(ctx.actor, tool)) throw notFound("Listing");
    const clean = cleanToolInput(fields);
    await ctx.db.patch(toolId, {
      ...clean,
      category: fields.category,
      condition: fields.condition,
      updatedAt: Date.now(),
    });
    await audit(ctx, { actor: ctx.user, action: "tool.updated", targetType: "tool", targetId: toolId });
    return null;
  },
});

export const remove = userMutation({
  args: { toolId: v.id("tools") },
  returns: v.object({ affectedRequests: v.number() }),
  handler: async (ctx, { toolId }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || !policy.deleteTool(ctx.actor, tool)) throw notFound("Listing");
    const affectedRequests = await retireTool(ctx, tool, ctx.user, "Removed by lender");
    await audit(ctx, {
      actor: ctx.user,
      action: "tool.deleted",
      targetType: "tool",
      targetId: toolId,
      details: { affectedRequests },
    });
    return { affectedRequests };
  },
});

/**
 * Photos: the client resizes to WebP (which also strips EXIF/GPS) and uploads
 * straight to Convex storage, then attaches the file here. The server re-checks
 * type and size from storage metadata — the client's word is not enough.
 *
 * A rejected or abandoned upload is never attached to anything; the daily
 * retention job deletes unattached files (a throw here would roll back any
 * delete we attempted, so we don't pretend to).
 */
export const generateUploadUrl = userMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await enforceRateLimit(ctx, "uploadPhoto", ctx.user._id);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setPhoto = userMutation({
  args: { toolId: v.id("tools"), storageId: v.union(v.id("_storage"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { toolId, storageId }) => {
    const tool = await ctx.db.get(toolId);
    if (!tool || !policy.updateTool(ctx.actor, tool)) throw notFound("Listing");
    if (storageId) {
      const meta = await ctx.db.system.get(storageId);
      if (!meta) throw invalid("That upload didn't arrive. Try again.");
      const okType = !!meta.contentType && LIMITS.photo.types.includes(meta.contentType);
      if (!okType || meta.size > LIMITS.photo.maxBytes) {
        throw invalid("Photos must be JPEG, PNG or WebP and under 2 MB.");
      }
      // A file can only belong to one listing.
      const taken = await ctx.db
        .query("tools")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .filter((q) => q.eq(q.field("photoId"), storageId))
        .first();
      if (taken && taken._id !== toolId) throw invalid("That upload is already in use.");
    }
    if (tool.photoId && tool.photoId !== storageId) await ctx.storage.delete(tool.photoId);
    await ctx.db.patch(toolId, { photoId: storageId ?? undefined, updatedAt: Date.now() });
    await audit(ctx, { actor: ctx.user, action: storageId ? "tool.photo_set" : "tool.photo_removed", targetType: "tool", targetId: toolId });
    return null;
  },
});
