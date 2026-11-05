import { v } from "convex/values";
import { query } from "./_generated/server";
import { audit } from "./lib/audit";
import { ensureCommunity, getCommunity, newInviteCode } from "./lib/community";
import { communityTimeZone } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { invalid } from "./lib/errors";
import { adminMutation, adminQuery, authorize } from "./lib/functions";
import { policy } from "./lib/policy";
import { vJoinPolicy } from "./lib/validators";

/**
 * PUBLIC. What a visitor needs to decide whether to join: the community's
 * name, what it's for, how joining works and the house rules. The invite
 * code is never part of this.
 */
export const publicInfo = query({
  args: {},
  returns: v.object({
    name: v.string(),
    tagline: v.string(),
    joinPolicy: vJoinPolicy,
    guidelines: v.string(),
    contactEmail: v.union(v.string(), v.null()),
    timeZone: v.string(),
  }),
  handler: async (ctx) => {
    const c = await getCommunity(ctx);
    return {
      name: c.name,
      tagline: c.tagline,
      joinPolicy: c.joinPolicy,
      guidelines: c.guidelines,
      contactEmail: c.contactEmail ?? null,
      timeZone: communityTimeZone(),
    };
  },
});

/** Admin view, including the invite code (the only secret in here). */
export const adminSettings = adminQuery({
  args: {},
  returns: v.object({
    name: v.string(),
    tagline: v.string(),
    joinPolicy: vJoinPolicy,
    guidelines: v.string(),
    contactEmail: v.union(v.string(), v.null()),
    inviteCode: v.union(v.string(), v.null()),
    timeZone: v.string(),
  }),
  handler: async (ctx) => {
    authorize(policy.configureCommunity(ctx.actor));
    const c = await getCommunity(ctx);
    return {
      name: c.name,
      tagline: c.tagline,
      joinPolicy: c.joinPolicy,
      guidelines: c.guidelines,
      contactEmail: c.contactEmail ?? null,
      inviteCode: c.inviteCode,
      timeZone: communityTimeZone(),
    };
  },
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const update = adminMutation({
  args: {
    name: v.string(),
    tagline: v.string(),
    joinPolicy: vJoinPolicy,
    guidelines: v.string(),
    contactEmail: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    authorize(policy.configureCommunity(ctx.actor));
    const name = args.name.trim().replace(/\s+/g, " ");
    const tagline = args.tagline.trim().replace(/\s+/g, " ");
    const guidelines = args.guidelines.trim().replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n");
    const contactEmail = args.contactEmail?.trim().toLowerCase() || undefined;
    if (name.length < LIMITS.communityName.min || name.length > LIMITS.communityName.max) {
      throw invalid(`The name must be ${LIMITS.communityName.min}–${LIMITS.communityName.max} characters.`);
    }
    if (tagline.length > LIMITS.tagline.max) throw invalid(`Keep the tagline under ${LIMITS.tagline.max} characters.`);
    if (!guidelines) throw invalid("Members agree to the guidelines when they join, so they can't be empty.");
    if (guidelines.length > LIMITS.guidelines.max) throw invalid(`Keep the guidelines under ${LIMITS.guidelines.max} characters.`);
    if (contactEmail && !EMAIL_RE.test(contactEmail)) throw invalid("That contact email doesn't look right.");

    const row = await ensureCommunity(ctx);
    const changed = (["name", "tagline", "joinPolicy", "guidelines", "contactEmail"] as const).filter(
      (k) => ({ name, tagline, joinPolicy: args.joinPolicy, guidelines, contactEmail })[k] !== row[k],
    );
    if (changed.length === 0) return null;
    await ctx.db.patch(row._id, {
      name,
      tagline,
      joinPolicy: args.joinPolicy,
      guidelines,
      contactEmail,
      updatedAt: Date.now(),
      updatedBy: ctx.user._id,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: "community.updated",
      targetType: "community",
      targetId: row._id,
      details: { fields: changed.join(","), joinPolicy: args.joinPolicy },
    });
    return null;
  },
});

/** New invite link; every old link stops working immediately. */
export const rotateInvite = adminMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    authorize(policy.configureCommunity(ctx.actor));
    const row = await ensureCommunity(ctx);
    const inviteCode = newInviteCode();
    await ctx.db.patch(row._id, { inviteCode, updatedAt: Date.now(), updatedBy: ctx.user._id });
    await audit(ctx, { actor: ctx.user, action: "community.invite_rotated", targetType: "community", targetId: row._id });
    return inviteCode;
  },
});
