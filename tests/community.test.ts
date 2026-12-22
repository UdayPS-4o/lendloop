import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { addDays, todayIn } from "../convex/lib/dates";

/**
 * Running a real community: who gets in, how neighbours coordinate, how
 * admins moderate, and how people leave with their data.
 */

const modules = import.meta.glob("../convex/**/*.*s");
const NOW = new Date("2026-11-04T10:00:00Z");
const TODAY = "2026-11-04";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.APP_URL = "http://app.test";
  delete process.env.ADMIN_EMAILS;
  delete process.env.LENDLOOP_TIMEZONE;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function code(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ConvexError) return (e.data as { code: string }).code;
    throw e;
  }
  return "OK";
}

function world() {
  const t = convexTest(schema, modules);
  const signIn = async (who: string, opts: { verified?: boolean } = {}) => {
    const email = `${who}@example.com`;
    const user = t.withIdentity({
      subject: `user_${who}`,
      tokenIdentifier: `test|${who}`,
      name: `${who[0].toUpperCase()}${who.slice(1)} Tester`,
      email,
      emailVerified: opts.verified ?? true,
    });
    const id = await user.mutation(api.users.ensureCurrent, {});
    return Object.assign(user, { id, email });
  };
  /** Signed in and admitted. */
  const member = async (who: string) => {
    const u = await signIn(who);
    await t.run((ctx) => ctx.db.patch(u.id, { status: "active", memberSince: Date.now() }));
    return u;
  };
  const admin = async (who = "root") => {
    process.env.ADMIN_EMAILS = `someone-else@example.com, ${who}@example.com`;
    try {
      return await signIn(who);
    } finally {
      delete process.env.ADMIN_EMAILS;
    }
  };
  const outbox = () => t.run((ctx) => ctx.db.query("outbox").collect());
  return { t, signIn, member, admin, outbox };
}

async function lendingPair() {
  const w = world();
  const alice = await w.member("alice");
  const bob = await w.member("bob");
  const drillId = await alice.mutation(api.tools.create, {
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "Two batteries and a box of bits.",
    pickupNote: "Blue door at no. 22, ring twice.",
  });
  const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 3) });
  return { ...w, alice, bob, drillId, loanId };
}

// ---------------------------------------------------------------------------

describe("joining", () => {
  it("a first visit sees no record (null), not an error, until the shell creates one", async () => {
    const { t } = world();
    const fresh = t.withIdentity({ subject: "user_fresh", tokenIdentifier: "test|fresh", email: "fresh@example.com", emailVerified: true, name: "Fresh Face" });
    expect(await fresh.query(api.users.me, {})).toBeNull();
    expect(await t.query(api.users.me, {})).toBeNull(); // signed out entirely
    await fresh.mutation(api.users.ensureCurrent, {});
    expect((await fresh.query(api.users.me, {}))!.status).toBe("new");
  });

  it("new sign-ins wait at the door until an admin lets them in", async () => {
    const { signIn, admin, outbox } = world();
    const root = await admin();
    await root.mutation(api.community.update, { name: "Elm Street", tagline: "Share the shed", joinPolicy: "approval", guidelines: "Be kind." });
    const sam = await signIn("sam");

    expect((await sam.query(api.users.me, {}))!.status).toBe("new");
    expect(await code(sam.query(api.tools.browse, {}))).toBe("NOT_A_MEMBER");
    expect(await code(sam.mutation(api.users.join, { acceptGuidelines: false }))).toBe("INVALID_INPUT");

    expect(await sam.mutation(api.users.join, { acceptGuidelines: true, area: "  Mill   Lane ", note: "Tom told me about it" })).toEqual({ status: "pending" });
    expect(await code(sam.query(api.tools.browse, {}))).toBe("NOT_A_MEMBER");
    // Admins get a pointer email: "someone is waiting", no details.
    expect((await outbox()).map((r) => [r.type, r.recipientId])).toEqual([["member.requested", root.id]]);

    const [queued] = await root.query(api.members.queue, {});
    expect(queued).toMatchObject({ _id: sam.id, area: "Mill Lane", note: "Tom told me about it", email: "s••••m@example.com" });

    await root.mutation(api.members.approve, { userId: sam.id });
    expect((await sam.query(api.users.me, {}))!.status).toBe("active");
    expect(await code(sam.query(api.tools.browse, {}))).toBe("OK");
    expect((await outbox()).at(-1)).toMatchObject({ type: "member.approved", recipientId: sam.id });
  });

  it("an invite link skips the queue; rotating it revokes old links", async () => {
    const { t, signIn, admin } = world();
    const root = await admin();
    const code1 = await root.mutation(api.community.rotateInvite, {});
    expect(code1).toMatch(/^[a-hjkmnp-z2-9]{16}$/);

    const ana = await signIn("ana");
    expect(await ana.mutation(api.users.join, { acceptGuidelines: true, inviteCode: code1.toUpperCase() })).toEqual({ status: "active" });

    const code2 = await root.mutation(api.community.rotateInvite, {});
    expect(code2).not.toBe(code1);
    const ben = await signIn("ben");
    expect(await ben.mutation(api.users.join, { acceptGuidelines: true, inviteCode: code1 })).toEqual({ status: "new", inviteRejected: true });
    expect((await ben.query(api.users.me, {}))!.status).toBe("new"); // a bad code doesn't silently queue them

    // The public page never exposes the code.
    expect(JSON.stringify(await t.query(api.community.publicInfo, {}))).not.toContain(code2);
  });

  it("wrong invite codes count towards the hourly limit", async () => {
    const { signIn, admin } = world();
    const root = await admin();
    await root.mutation(api.community.rotateInvite, {});
    const eve = await signIn("eve");
    for (let i = 0; i < 10; i++) {
      expect(await eve.mutation(api.users.join, { acceptGuidelines: true, inviteCode: `guess${i}` })).toMatchObject({ inviteRejected: true });
    }
    expect(await code(eve.mutation(api.users.join, { acceptGuidelines: true, inviteCode: "guess10" }))).toBe("RATE_LIMITED");
  });

  it("a suspended person can't delete the account to shake off the suspension", async () => {
    const { signIn, admin } = world();
    const root = await admin();
    const invite = await root.mutation(api.community.rotateInvite, {});
    const sid = await signIn("sid");
    await sid.mutation(api.users.join, { acceptGuidelines: true, inviteCode: invite });
    const sidId = (await sid.query(api.users.me, {}))!._id;
    await root.mutation(api.members.suspend, { userId: sidId, reason: "Kept tools for weeks" });
    expect(await code(sid.mutation(api.account.deleteAccount, { confirm: "DELETE" }))).toBe("CONFLICT");
    expect((await sid.query(api.users.me, {}))!.status).toBe("suspended");
  });

  it("an open community lets people straight in", async () => {
    const { signIn, admin } = world();
    const root = await admin();
    await root.mutation(api.community.update, { name: "Elm Street", tagline: "Share the shed", joinPolicy: "open", guidelines: "Be kind." });
    const zoe = await signIn("zoe");
    expect(await zoe.mutation(api.users.join, { acceptGuidelines: true })).toEqual({ status: "active" });
  });

  it("ADMIN_EMAILS only trusts verified addresses", async () => {
    const { signIn } = world();
    process.env.ADMIN_EMAILS = "mallory@example.com";
    const unverified = await signIn("mallory", { verified: false });
    expect(await unverified.query(api.users.me, {}))!.toMatchObject({ role: "user", status: "new" });
    delete process.env.ADMIN_EMAILS;
  });

  it("only admins see the queue or change community settings", async () => {
    const { member } = world();
    const bob = await member("bob");
    expect(await code(bob.query(api.members.queue, {}))).toBe("FORBIDDEN");
    expect(await code(bob.query(api.community.adminSettings, {}))).toBe("FORBIDDEN");
    expect(await code(bob.mutation(api.community.rotateInvite, {}))).toBe("FORBIDDEN");
  });
});

describe("suspension", () => {
  it("takes listings down, cancels upcoming requests, and locks the member out", async () => {
    const { alice, bob, drillId, loanId, admin, member, t } = await lendingPair();
    const root = await admin();
    const carol = await member("carol");
    const ladder = await bob.mutation(api.tools.create, { name: "Ladder", category: "ladders", condition: "fair", description: "Six metres, two sections." });
    const carolsRequest = await carol.mutation(api.loans.request, { toolId: ladder, startDate: addDays(TODAY, 2), endDate: addDays(TODAY, 3) });

    expect(await root.mutation(api.members.suspend, { userId: bob.id, reason: "Kept tools for weeks" })).toEqual({ listingsRemoved: 1, requestsCancelled: 1 });
    expect(await code(bob.query(api.tools.browse, {}))).toBe("NOT_A_MEMBER");
    expect((await bob.query(api.users.me, {}))!.statusReason).toBe("Kept tools for weeks");
    expect((await t.run((ctx) => ctx.db.get(loanId)))?.status).toBe("cancelled");
    expect((await t.run((ctx) => ctx.db.get(carolsRequest)))?.status).toBe("declined");
    expect((await alice.query(api.tools.browse, {})).map((x) => x._id)).toEqual([drillId]);

    await root.mutation(api.members.reinstate, { userId: bob.id });
    expect(await code(bob.query(api.tools.browse, {}))).toBe("OK");
  });

  it("admins can't suspend themselves or each other", async () => {
    const { admin, t } = world();
    const root = await admin("root");
    const other = await admin("other");
    expect(await code(root.mutation(api.members.suspend, { userId: root.id, reason: "test" }))).toBe("FORBIDDEN");
    expect(await code(root.mutation(api.members.suspend, { userId: other.id, reason: "test" }))).toBe("FORBIDDEN");
    expect((await t.run((ctx) => ctx.db.get(other.id)))?.status).toBe("active");
  });

  it("admins can appoint co-admins from the app, but only members, and not demote", async () => {
    const { admin, member, signIn, t } = world();
    const root = await admin("root");
    const bob = await member("bob");
    const applicant = await signIn("carol");
    expect(await code(bob.mutation(api.members.makeAdmin, { userId: bob.id }))).toBe("FORBIDDEN");
    expect(await code(root.mutation(api.members.makeAdmin, { userId: applicant.id }))).toBe("INVALID_TRANSITION");
    await root.mutation(api.members.makeAdmin, { userId: bob.id });
    expect((await bob.query(api.users.me, {}))!.role).toBe("admin");
    // Bob can now leave the community in root's hands, and vice versa.
    expect(await code(root.mutation(api.account.deleteAccount, { confirm: "DELETE" }))).toBe("OK");
    const log = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(log.some((e) => e.action === "user.role_changed" && e.targetId === bob.id)).toBe(true);
  });
});

describe("arranging a loan", () => {
  it("the pickup note is private until the request is approved", async () => {
    const { alice, bob, drillId, loanId } = await lendingPair();
    expect((await bob.query(api.tools.get, { toolId: drillId })).pickupNote).toBeNull();
    expect(JSON.stringify(await bob.query(api.tools.browse, {}))).not.toContain("Blue door");
    expect((await bob.query(api.loans.get, { loanId })).pickupNote).toBeNull();
    expect((await alice.query(api.loans.get, { loanId })).pickupNote).toBe("Blue door at no. 22, ring twice.");

    await alice.mutation(api.loans.approve, { loanId });
    expect((await bob.query(api.loans.get, { loanId })).pickupNote).toBe("Blue door at no. 22, ring twice.");
  });

  it("the thread is for the two of them only — not neighbours, not admins", async () => {
    const { alice, bob, loanId, admin, member } = await lendingPair();
    const root = await admin();
    const carol = await member("carol");
    await bob.mutation(api.messages.send, { loanId, body: "Saturday at 10?" });

    expect((await alice.query(api.messages.list, { loanId })).messages).toMatchObject([{ body: "Saturday at 10?", mine: false, author: "Bob T." }]);
    expect(await code(carol.query(api.messages.list, { loanId }))).toBe("NOT_FOUND");
    expect(await code(root.query(api.messages.list, { loanId }))).toBe("NOT_FOUND");
    expect(await code(root.mutation(api.messages.send, { loanId, body: "hi" }))).toBe("NOT_FOUND");
    // An admin can see the loan exists, but not what was said.
    expect((await root.query(api.loans.get, { loanId })).thread).toEqual({ canRead: false, canSend: false });
  });

  it("tracks unread, and emails at most once per quiet period", async () => {
    const { alice, bob, loanId, outbox } = await lendingPair();
    const before = (await outbox()).length;
    expect(await code(bob.mutation(api.messages.send, { loanId, body: "   " }))).toBe("INVALID_INPUT");
    await bob.mutation(api.messages.send, { loanId, body: "Saturday at 10?" });
    await bob.mutation(api.messages.send, { loanId, body: "Or Sunday works too" });
    const sent = (await outbox()).slice(before);
    expect(sent.map((r) => [r.type, r.recipientId])).toEqual([["loan.message", alice.id]]);

    expect((await alice.query(api.loans.counts, {})).unreadIncoming).toBe(1);
    expect((await alice.query(api.loans.incoming, {}))[0].unread).toBe(true);
    await alice.mutation(api.messages.markRead, { loanId });
    expect((await alice.query(api.loans.counts, {})).unreadIncoming).toBe(0);
    expect((await bob.query(api.loans.counts, {})).unreadRequests).toBe(0); // your own messages aren't unread

    vi.setSystemTime(NOW.getTime() + 11 * 60_000);
    await bob.mutation(api.messages.send, { loanId, body: "Still keen!" });
    expect((await outbox()).slice(before)).toHaveLength(2);
  });

  it("closes the thread once the loan is settled", async () => {
    const { alice, bob, loanId } = await lendingPair();
    await alice.mutation(api.loans.decline, { loanId });
    expect(await code(bob.mutation(api.messages.send, { loanId, body: "Why?" }))).toBe("INVALID_TRANSITION");
  });

  it("respects notification preferences", async () => {
    const { alice, bob, drillId, outbox } = await lendingPair();
    await alice.mutation(api.users.setNotifications, { requests: false, updates: true, messages: true, reminders: true });
    const before = (await outbox()).length;
    await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 10), endDate: addDays(TODAY, 11) });
    expect((await outbox()).length).toBe(before);
  });
});

describe("photos", () => {
  it("only accepts real images under the size limit; rejects and leftovers are cleaned up", async () => {
    const { t, alice, bob, drillId } = await lendingPair();
    const store = (blob: Blob) => t.run((ctx) => ctx.storage.store(blob));
    const text = await store(new Blob(["not an image"], { type: "text/plain" }));
    const huge = await store(new Blob([new Uint8Array(2_000_001)], { type: "image/jpeg" }));
    expect(await code(alice.mutation(api.tools.setPhoto, { toolId: drillId, storageId: text }))).toBe("INVALID_INPUT");
    expect(await code(alice.mutation(api.tools.setPhoto, { toolId: drillId, storageId: huge }))).toBe("INVALID_INPUT");

    const first = await store(new Blob([new Uint8Array(2048)], { type: "image/webp" }));
    expect(await code(bob.mutation(api.tools.setPhoto, { toolId: drillId, storageId: first }))).toBe("NOT_FOUND");
    await alice.mutation(api.tools.setPhoto, { toolId: drillId, storageId: first });
    expect((await bob.query(api.tools.get, { toolId: drillId })).photoUrl).toBeTruthy();

    // Replacing a photo deletes the old file straight away.
    const second = await store(new Blob([new Uint8Array(4096)], { type: "image/webp" }));
    await alice.mutation(api.tools.setPhoto, { toolId: drillId, storageId: second });
    expect(await t.run((ctx) => ctx.storage.getUrl(first))).toBeNull();

    // Rejected and abandoned uploads are swept by the daily retention job.
    vi.setSystemTime(NOW.getTime() + 2 * 86_400_000);
    await t.mutation(internal.monitoring.prune, {});
    expect(await t.run((ctx) => ctx.storage.getUrl(text))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(huge))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(second))).not.toBeNull(); // in use: kept
  });
});

describe("reports", () => {
  it("members flag things once; admins see and close them", async () => {
    const { alice, bob, drillId, admin } = await lendingPair();
    const root = await admin();
    expect(await code(alice.mutation(api.reports.create, { toolId: drillId, reason: "spam" }))).toBe("INVALID_INPUT"); // own listing
    await bob.mutation(api.reports.create, { toolId: drillId, reason: "unsafe", note: "Battery gets very hot" });
    expect(await code(bob.mutation(api.reports.create, { toolId: drillId, reason: "unsafe" }))).toBe("CONFLICT");
    expect(await code(bob.query(api.reports.list, {}))).toBe("FORBIDDEN");

    const [report] = await root.query(api.reports.list, {});
    expect(report).toMatchObject({ reason: "unsafe", note: "Battery gets very hot", reporter: "Bob T.", target: { label: "Cordless drill", personId: alice.id } });
    await root.mutation(api.reports.resolve, { reportId: report._id, outcome: "resolved" });
    expect(await root.query(api.reports.list, {})).toEqual([]);
    expect((await root.query(api.members.attention, {})).openReports).toBe(0);
  });
});

describe("leaving", () => {
  it("export includes your data and nobody else's contact details", async () => {
    const { bob, loanId } = await lendingPair();
    await bob.mutation(api.messages.send, { loanId, body: "Saturday at 10?" });
    const data = await bob.mutation(api.account.exportData, {});
    expect(data.profile).toMatchObject({ email: "bob@example.com", membership: "active" });
    expect(data.loans).toMatchObject([{ role: "borrower", tool: "Cordless drill", with: "Alice T." }]);
    expect(data.messages).toMatchObject([{ body: "Saturday at 10?" }]);
    expect(JSON.stringify(data)).not.toContain("alice@example.com");
  });

  it("deleting an account waits for tools to come home, then erases you", async () => {
    const { t, alice, bob, loanId, signIn } = await lendingPair();
    await alice.mutation(api.loans.approve, { loanId });
    await bob.mutation(api.messages.send, { loanId, body: "Got it, thanks!" });
    vi.setSystemTime(new Date("2026-11-06T10:00:00Z")); // the drill is out
    expect(await code(bob.mutation(api.account.deleteAccount, { confirm: "DELETE" }))).toBe("CONFLICT");
    expect(await code(alice.mutation(api.account.deleteAccount, { confirm: "DELETE" }))).toBe("CONFLICT");

    await alice.mutation(api.loans.markReturned, { loanId });
    await bob.mutation(api.account.deleteAccount, { confirm: "DELETE" });

    const gone = (await t.run((ctx) => ctx.db.get(bob.id)))!;
    expect(gone).toMatchObject({ name: "Former neighbour", status: "left", tokenIdentifier: `deleted:${bob.id}` });
    expect(gone.email).toBeUndefined();
    expect(await bob.query(api.users.me, {})).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("loanMessages").collect())).toEqual([]);
    // Alice's history is intact, with Bob anonymised.
    expect((await alice.query(api.loans.incoming, {}))[0].counterpart.name).toBe("Former neighbour");
    // Signing in again starts fresh.
    const again = await signIn("bob");
    expect(again.id).not.toBe(bob.id);
    expect((await again.query(api.users.me, {}))!.status).toBe("new");
  });

  it("the last admin can't delete themselves", async () => {
    const { admin } = world();
    const root = await admin();
    expect(await code(root.mutation(api.account.deleteAccount, { confirm: "DELETE" }))).toBe("CONFLICT");
  });
});

describe("community timezone", () => {
  it("'today' follows the community's clock, not UTC", () => {
    const lateEvening = new Date("2026-11-04T23:30:00Z").getTime();
    expect(todayIn("UTC", lateEvening)).toBe("2026-11-04");
    expect(todayIn("Asia/Kolkata", lateEvening)).toBe("2026-11-05");
    expect(todayIn("America/Los_Angeles", lateEvening)).toBe("2026-11-04");
  });

  it("drives booking rules", async () => {
    const { alice, bob } = await lendingPair();
    const ladder = await alice.mutation(api.tools.create, { name: "Ladder", category: "ladders", condition: "fair", description: "Six metres, two sections." });
    vi.setSystemTime(new Date("2026-11-04T23:30:00Z"));
    process.env.LENDLOOP_TIMEZONE = "Asia/Kolkata"; // already the 5th there
    expect(await code(bob.mutation(api.loans.request, { toolId: ladder, startDate: TODAY, endDate: TODAY }))).toBe("INVALID_INPUT");
    expect(await code(bob.mutation(api.loans.request, { toolId: ladder, startDate: "2026-11-05", endDate: "2026-11-05" }))).toBe("OK");
  });
});

describe("retention", () => {
  it("loan chats go 180 days after the loan closes; open loans keep theirs", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 202 })); // n8n accepts the notifications
    const { t, bob, loanId } = await lendingPair();
    await bob.mutation(api.messages.send, { loanId, body: "Could I pick it up Saturday morning?" });
    await bob.mutation(api.loans.cancel, { loanId });
    const messages = () => t.run((ctx) => ctx.db.query("loanMessages").withIndex("by_loan", (q) => q.eq("loanId", loanId)).collect());
    // The notifications those changes queued aren't what's under test: let them land before the six-month jump.
    await t.finishInProgressScheduledFunctions();
    await t.run(async (ctx) => {
      for (const f of await ctx.db.system.query("_scheduled_functions").collect()) if (f.state.kind === "pending") await ctx.scheduler.cancel(f._id);
    });

    vi.setSystemTime(NOW.getTime() + 179 * 86_400_000);
    await t.mutation(internal.monitoring.prune, {});
    expect(await messages()).toHaveLength(1);

    vi.setSystemTime(NOW.getTime() + 181 * 86_400_000);
    await t.mutation(internal.monitoring.prune, {});
    expect(await messages()).toHaveLength(0);
    const loan = await t.run((ctx) => ctx.db.get(loanId));
    expect(loan?.status).toBe("cancelled");
    expect(loan?.lastMessageAt).toBeUndefined();
  });
});
