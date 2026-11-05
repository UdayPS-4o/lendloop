import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { approvedLoans } from "./lib/availability";
import { addDays, rangesOverlap, localToday } from "./lib/dates";
import { COMMUNITY_DEFAULTS, newInviteCode } from "./lib/community";
import { type Category, type Condition, NOTIFY_DEFAULTS } from "./lib/domain";

/**
 * Demo tooling. Internal-only (needs a deploy key) AND gated on DEMO_MODE=true
 * in the deployment environment, so it can't run against production by
 * accident.
 *
 *   npx convex run demo:seed '{"you":"you@example.com"}'
 *   npx convex run demo:tamperAudit '{"seq":3}'   # then watch the app flag it
 */

function assertDemo() {
  if (process.env.DEMO_MODE !== "true") {
    throw new Error("Demo functions are disabled. Set DEMO_MODE=true on a dev deployment.");
  }
}

const NEIGHBOURS = [
  { name: "Priya Sharma", email: "priya@example.com", trusted: true, area: "Elm St, north end" },
  { name: "Marcus Lee", email: "marcus@example.com", trusted: false, area: "Corner of Elm & 3rd" },
  { name: "Ana García", email: "ana@example.com", trusted: true, area: "Allotments side" },
  { name: "Tom Becker", email: "tom@example.com", trusted: false, area: "Mill Lane" },
  { name: "Wen Zhou", email: "wen@example.com", trusted: false, area: "Elm St, by the school" },
];

/** Someone waiting in the join queue, so the admin flow has something to do. */
const APPLICANT = {
  name: "Sam Okafor",
  email: "sam@example.com",
  area: "Just moved to Mill Lane",
  note: "Moved in last month — Tom from no. 14 told me about this. Happy to lend a ladder and a jigsaw.",
};

const TOOLS: { owner: number; name: string; category: Category; condition: Condition; description: string }[] = [
  { owner: 0, name: "Cordless drill (18V)", category: "power_tools", condition: "like_new", description: "Makita with two batteries, charger and a box of bits. Great for flat-pack and shelves." },
  { owner: 0, name: "Pressure washer", category: "cleaning", condition: "good", description: "2000 PSI electric. Patio, bikes, bins. Hose and two nozzles included." },
  { owner: 0, name: "Stand mixer", category: "kitchen", condition: "good", description: "KitchenAid 4.8L with dough hook, whisk and paddle. Please return clean!" },
  { owner: 1, name: "Extension ladder (6m)", category: "ladders", condition: "fair", description: "Aluminium, two sections. Fine for gutters and first-floor windows." },
  { owner: 1, name: "Socket set", category: "automotive", condition: "good", description: "94-piece metric and imperial set in a carry case. One 10mm missing, naturally." },
  { owner: 2, name: "Hedge trimmer", category: "garden", condition: "like_new", description: "Cordless Bosch, 50cm blade. Battery lasts about 40 minutes of trimming." },
  { owner: 2, name: "Wheelbarrow", category: "garden", condition: "worn", description: "Sturdy steel barrow. Tyre holds air; the paint has seen things." },
  { owner: 2, name: "Lawn aerator", category: "garden", condition: "good", description: "Manual rolling spike aerator. Best used after rain." },
  { owner: 3, name: "4-person tent", category: "camping", condition: "good", description: "Coleman dome tent, pitched in 10 minutes. Footprint and pegs included." },
  { owner: 3, name: "Camping stove", category: "camping", condition: "like_new", description: "Two-burner gas stove with windshield. Gas canister not included." },
  { owner: 3, name: "Circular saw", category: "power_tools", condition: "good", description: "Corded 1400W with a fresh 24T blade and a guide rail." },
  { owner: 4, name: "Carpet cleaner", category: "cleaning", condition: "good", description: "Bissell upright carpet washer. Bring your own cleaning solution." },
  { owner: 4, name: "Stud finder & laser level", category: "hand_tools", condition: "new", description: "Self-levelling cross-line laser plus a stud finder. For hanging things straight." },
  { owner: 4, name: "Pasta machine", category: "kitchen", condition: "like_new", description: "Marcato Atlas 150 with fettuccine and tagliolini cutters." },
];

async function upsertUser(ctx: MutationCtx, n: (typeof NEIGHBOURS)[number]) {
  const existing = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", n.email)).unique();
  if (existing) return existing._id;
  const now = Date.now();
  return await ctx.db.insert("users", {
    tokenIdentifier: `demo|${n.email}`,
    name: n.name,
    email: n.email,
    role: "user",
    trustedLender: n.trusted,
    trustedAt: n.trusted ? now : undefined,
    status: "active",
    area: n.area,
    memberSince: now - 90 * 86_400_000,
    guidelinesAcceptedAt: now - 90 * 86_400_000,
    notify: { ...NOTIFY_DEFAULTS },
  });
}

const PICKUP: Record<string, string> = {
  "Cordless drill (18V)": "Blue door at no. 22 — ring twice, I'm usually in the workshop out back.",
  "Pressure washer": "From the garage at no. 22. Weekday evenings after 6 work best.",
  "Hedge trimmer": "Shed by the allotment gate. I'll leave the battery charged.",
  "4-person tent": "Mill Lane no. 14, porch. Message me and I'll leave it out.",
};

async function addTool(ctx: MutationCtx, ownerId: Id<"users">, t: (typeof TOOLS)[number]) {
  return await ctx.db.insert("tools", {
    ownerId,
    name: t.name,
    category: t.category,
    condition: t.condition,
    description: t.description,
    pickupNote: PICKUP[t.name],
    status: "active",
    updatedAt: Date.now(),
  });
}

async function addLoan(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  borrowerId: Id<"users">,
  start: number,
  end: number,
  status: Doc<"loans">["status"],
  message?: string,
) {
  const today = localToday();
  const now = Date.now();
  return await ctx.db.insert("loans", {
    toolId: tool._id,
    ownerId: tool.ownerId,
    borrowerId,
    startDate: addDays(today, start),
    endDate: addDays(today, end),
    message,
    status,
    decidedAt: status === "pending" ? undefined : now,
    returnedAt: status === "returned" ? now : undefined,
    updatedAt: now,
  });
}

export const seed = internalMutation({
  args: { you: v.optional(v.string()) },
  handler: async (ctx, { you }) => {
    assertDemo();
    const existingTools = await ctx.db.query("tools").first();
    if (existingTools) return { skipped: "Data already present — seed is a one-shot on an empty deployment." };

    if (!(await ctx.db.query("community").first())) {
      await ctx.db.insert("community", {
        ...COMMUNITY_DEFAULTS,
        name: "Elm Street Tool Library",
        tagline: "Forty-odd households, one shared shed. Borrow it before you buy it.",
        inviteCode: newInviteCode(),
        updatedAt: Date.now(),
      });
    }

    const ids = [];
    for (const n of NEIGHBOURS) ids.push(await upsertUser(ctx, n));
    if (!(await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", APPLICANT.email)).unique())) {
      const now = Date.now();
      await ctx.db.insert("users", {
        tokenIdentifier: `demo|${APPLICANT.email}`,
        name: APPLICANT.name,
        email: APPLICANT.email,
        role: "user",
        trustedLender: false,
        status: "pending",
        area: APPLICANT.area,
        joinNote: APPLICANT.note,
        joinRequestedAt: now - 5 * 3_600_000,
        guidelinesAcceptedAt: now - 5 * 3_600_000,
        notify: { ...NOTIFY_DEFAULTS },
      });
    }
    const tools: Doc<"tools">[] = [];
    for (const t of TOOLS) tools.push((await ctx.db.get(await addTool(ctx, ids[t.owner], t)))!);
    const byName = (name: string) => tools.find((t) => t.name === name)!;

    // A realistic spread of loan states.
    const drill = await addLoan(ctx, byName("Cordless drill (18V)"), ids[1], -6, -2, "approved", "Putting up shelves this weekend!"); // overdue
    await addThread(ctx, drill, [
      [ids[1], "Thanks Priya! Could I grab it Saturday morning?"],
      [ids[0], "Sure — any time after 9. Bits are in the side pocket."],
      [ids[0], "Hi Marcus, any chance you could drop it back this week? Need it for a job Friday."],
    ]);
    await addLoan(ctx, byName("4-person tent"), ids[2], -1, 3, "approved"); // out now
    await addLoan(ctx, byName("Pressure washer"), ids[4], 5, 7, "pending", "Patio clean before a barbecue.");
    await addLoan(ctx, byName("Hedge trimmer"), ids[3], 2, 4, "approved"); // upcoming
    await addLoan(ctx, byName("Socket set"), ids[0], -20, -15, "returned");
    await addLoan(ctx, byName("Wheelbarrow"), ids[4], -12, -10, "returned");

    let yours: string | null = null;
    if (you) {
      const me = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", you.toLowerCase())).unique();
      if (me) {
        yours = me._id;
        const mine = [
          { owner: -1, name: "Mitre saw", category: "power_tools" as const, condition: "good" as const, description: "10-inch compound mitre saw. Bring your own safety glasses." },
          { owner: -1, name: "Picnic set for 6", category: "camping" as const, condition: "like_new" as const, description: "Wicker basket with plates, cutlery, glasses and a blanket." },
        ];
        const myTools = [];
        for (const t of mine) myTools.push((await ctx.db.get(await addTool(ctx, me._id, t)))!);
        await addLoan(ctx, myTools[0], ids[1], 3, 5, "pending", "Need to cut skirting boards — I'll take good care of it.");
        await addLoan(ctx, myTools[1], ids[2], 8, 9, "pending");
        // You borrowed Ana's lawn aerator and it's a day late: the next
        // overdue run will send *you* a reminder (check Mailpit).
        await addLoan(ctx, byName("Lawn aerator"), me._id, -4, -1, "approved");
        // Make sure the person running the demo can use the app straight away.
        if ((me.status ?? "active") !== "active") {
          await ctx.db.patch(me._id, { status: "active", memberSince: Date.now(), guidelinesAcceptedAt: Date.now() });
        }
      }
    }

    await audit(ctx, { actor: null, action: "demo.seeded", targetType: "deployment", targetId: "demo", details: { tools: tools.length } });
    return { users: ids.length, tools: tools.length, attachedTo: yours };
  },
});

async function addThread(ctx: MutationCtx, loanId: Id<"loans">, lines: [Id<"users">, string][]) {
  let last: { at: number; by: Id<"users"> } | null = null;
  for (const [authorId, body] of lines) {
    await ctx.db.insert("loanMessages", { loanId, authorId, body });
    last = { at: Date.now(), by: authorId };
  }
  if (last) await ctx.db.patch(loanId, { lastMessageAt: last.at, lastMessageBy: last.by });
}

/** Simulate an attacker editing history directly in the database. */
export const tamperAudit = internalMutation({
  args: { seq: v.number() },
  handler: async (ctx, { seq }) => {
    assertDemo();
    const entry = await ctx.db.query("auditLog").withIndex("by_seq", (q) => q.eq("seq", seq)).unique();
    if (!entry) throw new Error(`No audit entry #${seq}`);
    await ctx.db.patch(entry._id, { action: `${entry.action}`, details: { ...(entry.details ?? {}), tampered: true } });
    return { tampered: seq };
  },
});

/**
 * Create an approved loan that is already overdue, so the reminder flow can
 * be exercised immediately:  npx convex run demo:makeOverdue '{"borrower":"you@example.com"}'
 */
export const makeOverdue = internalMutation({
  args: { borrower: v.string(), daysLate: v.optional(v.number()) },
  handler: async (ctx, { borrower, daysLate = 2 }) => {
    assertDemo();
    const user = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", borrower.toLowerCase())).unique();
    if (!user) throw new Error(`No user with email ${borrower}`);
    const tools = await ctx.db.query("tools").withIndex("by_status", (q) => q.eq("status", "active")).collect();
    const today = localToday();
    const window = { startDate: addDays(today, -(daysLate + 3)), endDate: addDays(today, -daysLate) };
    let tool: Doc<"tools"> | undefined;
    for (const t of tools) {
      if (t.ownerId === user._id) continue;
      // Respect the same no-double-booking rule the app enforces.
      const booked = await approvedLoans(ctx, t._id);
      if (!booked.some((l) => rangesOverlap(l, window))) {
        tool = t;
        break;
      }
    }
    if (!tool) throw new Error("No tool owned by someone else is free for that window");
    const loanId = await addLoan(ctx, tool, user._id, -(daysLate + 3), -daysLate, "approved");
    return { loanId, tool: tool.name };
  },
});
