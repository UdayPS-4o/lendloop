import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { vRole } from "./lib/validators";
import { getViewer } from "./lib/functions";
import { notFound, unauthenticated } from "./lib/errors";

/**
 * Create or refresh the caller's user record from their verified Clerk JWT.
 * Called by the client right after sign-in. Identity fields come from the
 * token (signed by Clerk), never from client-supplied arguments.
 */
export const ensureCurrent = mutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw unauthenticated();

    const name =
      identity.name?.trim() ||
      [identity.givenName, identity.familyName].filter(Boolean).join(" ").trim() ||
      identity.nickname ||
      identity.email?.split("@")[0] ||
      "Neighbour";
    const profile = {
      name: name.slice(0, 80),
      email: identity.email?.toLowerCase(),
      imageUrl: identity.pictureUrl,
    };

    const existing = await getViewer(ctx);
    if (existing) {
      if (
        existing.name !== profile.name ||
        existing.email !== profile.email ||
        existing.imageUrl !== profile.imageUrl
      ) {
        await ctx.db.patch(existing._id, profile);
      }
      return existing._id;
    }

    const id = await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      ...profile,
      role: "user",
      trustedLender: false,
    });
    const created = await ctx.db.get(id);
    await audit(ctx, { actor: created, action: "user.joined", targetType: "user", targetId: id });
    return id;
  },
});

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.union(v.string(), v.null()),
      imageUrl: v.union(v.string(), v.null()),
      role: vRole,
      trustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const user = await getViewer(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      email: user.email ?? null,
      imageUrl: user.imageUrl ?? null,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

/**
 * Role changes are deliberately NOT exposed to the app. Only someone holding
 * a deploy key can run this:
 *
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 *
 * so no client bug, XSS or compromised admin session can mint new admins.
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: vRole },
  returns: v.null(),
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.toLowerCase()))
      .unique();
    if (!user) throw notFound("User (they must sign in once first)");
    await ctx.db.patch(user._id, { role });
    await audit(ctx, {
      actor: null,
      action: "user.role_changed",
      targetType: "user",
      targetId: user._id,
      details: { from: user.role, to: role, via: "deploy-key" },
    });
    return null;
  },
});
