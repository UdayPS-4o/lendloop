import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit } from "./lib/audit";
import { approvedLoans, computeAvailability } from "./lib/availability";
import { getCommunity } from "./lib/community";
import { localToday } from "./lib/dates";
import { LIMITS, NOTIFY_DEFAULTS } from "./lib/domain";
import { invalid, notFound, unauthenticated } from "./lib/errors";
import { emitMemberEvent } from "./lib/events";
import { getViewer, isActiveMember, memberStatus, userQuery, viewerMutation } from "./lib/functions";
import { publicName } from "./lib/people";
import { enforceRateLimit } from "./lib/rateLimit";
import { timingSafeEqual } from "./lib/signing";
import { vCategory, vMemberStatus, vRole } from "./lib/validators";

/** Deploy-level admin allowlist: `ADMIN_EMAILS=you@example.com,co-admin@example.com`. */
function bootstrapAdmins(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Create or refresh the caller's user record from their verified Clerk JWT.
 * Called by the client right after sign-in. Identity fields come from the
 * token (signed by Clerk), never from client-supplied arguments.
 *
 * New people start as "new" and see the join screen. Anyone whose *verified*
 * email is in ADMIN_EMAILS becomes an active admin — that's how a fresh
 * deployment gets its first admin without a database console.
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
    const email = identity.email?.toLowerCase();
    const profile = { name: name.slice(0, 80), email, imageUrl: identity.pictureUrl };
    const isBootstrapAdmin = !!email && identity.emailVerified === true && bootstrapAdmins().has(email);

    const existing = await getViewer(ctx);
    if (existing) {
      if (existing.name !== profile.name || existing.email !== profile.email || existing.imageUrl !== profile.imageUrl) {
        await ctx.db.patch(existing._id, profile);
      }
      if (isBootstrapAdmin && (existing.role !== "admin" || !isActiveMember(existing))) {
        await ctx.db.patch(existing._id, { role: "admin", status: "active", memberSince: existing.memberSince ?? Date.now() });
        await audit(ctx, { actor: null, action: "user.role_changed", targetType: "user", targetId: existing._id, details: { from: existing.role, to: "admin", via: "ADMIN_EMAILS" } });
      }
      return existing._id;
    }

    const id = await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      ...profile,
      role: isBootstrapAdmin ? "admin" : "user",
      trustedLender: false,
      status: isBootstrapAdmin ? "active" : "new",
      memberSince: isBootstrapAdmin ? Date.now() : undefined,
      notify: { ...NOTIFY_DEFAULTS },
    });
    const created = await ctx.db.get(id);
    await audit(ctx, {
      actor: created,
      action: "user.signed_up",
      targetType: "user",
      targetId: id,
      details: isBootstrapAdmin ? { via: "ADMIN_EMAILS" } : undefined,
    });
    return id;
  },
});

/**
 * The signed-in person, or null when they have no record yet (their very first
 * visit, before ensureCurrent has run) or have deleted their account. Null is
 * the shell's cue to create the record, so this must not throw.
 */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      name: v.string(),
      publicName: v.string(),
      email: v.union(v.string(), v.null()),
      imageUrl: v.union(v.string(), v.null()),
      role: vRole,
      trustedLender: v.boolean(),
      status: vMemberStatus,
      statusReason: v.union(v.string(), v.null()),
      area: v.union(v.string(), v.null()),
      memberSince: v.union(v.number(), v.null()),
      notify: v.object({ requests: v.boolean(), updates: v.boolean(), messages: v.boolean(), reminders: v.boolean() }),
    }),
  ),
  handler: async (ctx) => {
    const u = await getViewer(ctx);
    if (!u || memberStatus(u) === "left") return null;
    return {
      _id: u._id,
      name: u.name,
      publicName: publicName(u),
      email: u.email ?? null,
      imageUrl: u.imageUrl ?? null,
      role: u.role,
      trustedLender: u.trustedLender,
      status: memberStatus(u)!,
      statusReason: u.statusReason ?? null,
      area: u.area ?? null,
      memberSince: u.memberSince ?? null,
      notify: { ...NOTIFY_DEFAULTS, ...u.notify },
    };
  },
});

function cleanArea(area: string | undefined) {
  const value = area?.trim().replace(/\s+/g, " ");
  if (!value) return undefined;
  if (value.length > LIMITS.area.max) throw invalid(`Keep your area under ${LIMITS.area.max} characters.`);
  return value;
}

/**
 * Ask to join (or join straight away with a valid invite code, or when the
 * community is open). Accepting the community guidelines is required and
 * recorded.
 */
export const join = viewerMutation({
  args: {
    acceptGuidelines: v.boolean(),
    inviteCode: v.optional(v.string()),
    area: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  returns: v.object({ status: vMemberStatus, inviteRejected: v.optional(v.boolean()) }),
  handler: async (ctx, { acceptGuidelines, inviteCode, area, note }) => {
    const status = memberStatus(ctx.user);
    if (status !== "new") return { status: status! };
    if (!acceptGuidelines) throw invalid("Please read and accept the community guidelines.");
    const joinNote = note?.trim() || undefined;
    if (joinNote && joinNote.length > LIMITS.joinNote.max) throw invalid(`Keep your note under ${LIMITS.joinNote.max} characters.`);
    await enforceRateLimit(ctx, "joinAttempt", ctx.user._id);

    const community = await getCommunity(ctx);
    const code = inviteCode?.trim().toLowerCase();
    const validInvite = !!code && !!community.inviteCode && timingSafeEqual(code, community.inviteCode);
    // Returned, not thrown: a throw rolls back the whole mutation, including the attempt we just counted.
    if (code && !validInvite) return { status: status!, inviteRejected: true };

    const now = Date.now();
    const joinsNow = community.joinPolicy === "open" || validInvite;
    await ctx.db.patch(ctx.user._id, {
      status: joinsNow ? "active" : "pending",
      area: cleanArea(area),
      joinNote,
      joinRequestedAt: now,
      guidelinesAcceptedAt: now,
      memberSince: joinsNow ? now : undefined,
    });
    await audit(ctx, {
      actor: ctx.user,
      action: joinsNow ? "member.joined" : "member.requested",
      targetType: "user",
      targetId: ctx.user._id,
      details: { via: validInvite ? "invite" : community.joinPolicy },
    });

    if (!joinsNow) {
      // Let the admins know someone is waiting (pointer email, no details).
      const admins = await ctx.db.query("users").withIndex("by_status", (q) => q.eq("status", "active")).collect();
      for (const admin of admins.filter((a) => a.role === "admin").slice(0, 10)) {
        await emitMemberEvent(ctx, { type: "member.requested", recipientId: admin._id, actorId: ctx.user._id });
      }
    }
    return { status: joinsNow ? ("active" as const) : ("pending" as const) };
  },
});

export const updateProfile = viewerMutation({
  args: { area: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { area }) => {
    await ctx.db.patch(ctx.user._id, { area: cleanArea(area) });
    return null;
  },
});

export const setNotifications = viewerMutation({
  args: { requests: v.boolean(), updates: v.boolean(), messages: v.boolean(), reminders: v.boolean() },
  returns: v.null(),
  handler: async (ctx, prefs) => {
    await enforceRateLimit(ctx, "changeSettings", ctx.user._id); // each change adds an audit row
    await ctx.db.patch(ctx.user._id, { notify: prefs });
    await audit(ctx, { actor: ctx.user, action: "user.notifications_changed", targetType: "user", targetId: ctx.user._id, details: prefs });
    return null;
  },
});

/** A neighbour's public profile: what helps you decide to lend or borrow. */
export const profile = userQuery({
  args: { userId: v.id("users") },
  returns: v.object({
    _id: v.id("users"),
    name: v.string(),
    area: v.union(v.string(), v.null()),
    trusted: v.boolean(),
    isAdmin: v.boolean(),
    isMe: v.boolean(),
    memberSince: v.union(v.number(), v.null()),
    stats: v.object({ lent: v.number(), borrowed: v.number(), onTime: v.union(v.number(), v.null()) }),
    tools: v.array(
      v.object({
        _id: v.id("tools"),
        name: v.string(),
        category: vCategory,
        photoUrl: v.union(v.string(), v.null()),
        available: v.boolean(),
      }),
    ),
  }),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    // Only members are visible to members. Same error either way.
    if (!user || !isActiveMember(user)) throw notFound("Neighbour");
    const [lent, borrowed, tools] = await Promise.all([
      ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", userId)).filter((q) => q.eq(q.field("status"), "returned")).collect(),
      ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", userId)).filter((q) => q.eq(q.field("status"), "returned")).collect(),
      ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", userId).eq("status", "active")).order("desc").take(50),
    ]);
    // "On time" = returned no later than the day after the end date.
    const onTime = borrowed.length
      ? Math.round((100 * borrowed.filter((l) => !l.returnedAt || new Date(l.returnedAt).toISOString().slice(0, 10) <= addOneDay(l.endDate)).length) / borrowed.length)
      : null;
    const today = localToday();
    return {
      _id: user._id,
      name: publicName(user),
      area: user.area ?? null,
      trusted: user.trustedLender,
      isAdmin: user.role === "admin",
      isMe: user._id === ctx.user._id,
      memberSince: user.memberSince ?? user._creationTime,
      stats: { lent: lent.length, borrowed: borrowed.length, onTime },
      tools: await Promise.all(
        tools.map(async (t) => ({
          _id: t._id,
          name: t.name,
          category: t.category,
          photoUrl: t.photoId ? await ctx.storage.getUrl(t.photoId) : null,
          available: computeAvailability(await approvedLoans(ctx, t._id), today).status === "available",
        })),
      ),
    };
  },
});

function addOneDay(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Any role change, demotion included, by someone holding the deploy key:
 *
 *   npx convex run --prod users:setRole '{"email":"them@example.com","role":"user"}'
 *
 * The app itself only ever promotes (members.makeAdmin: admin-only, active
 * members only, audited). Demotion stays out of the app on purpose, so a
 * compromised admin session can't lock the real admins out.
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
    // An admin is always an active member.
    await ctx.db.patch(user._id, { role, ...(role === "admin" ? { status: "active" as const, memberSince: user.memberSince ?? Date.now() } : {}) });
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
