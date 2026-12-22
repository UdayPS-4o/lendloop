import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { addDays } from "../convex/lib/dates";
import { AUDIENCES, SIGNATURE_HEADER, parseKeyring, signRequest, verifyRequest } from "../convex/lib/signing";

const modules = import.meta.glob("../convex/**/*.*s");

const EVENTS_KEYS = "e1:" + "e".repeat(40);
const CALLBACK_KEYS = "c1:" + "c".repeat(40);
const NOW = new Date("2026-11-04T10:00:00Z");
const TODAY = "2026-11-04";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.N8N_EVENTS_SIGNING_KEYS = EVENTS_KEYS;
  process.env.N8N_CALLBACK_SIGNING_KEYS = CALLBACK_KEYS;
  process.env.N8N_BASE_URL = "http://n8n.test";
  process.env.N8N_WEBHOOK_TOKEN = "t".repeat(40);
  process.env.APP_URL = "http://app.test";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Sign someone in. By default they're also an active member (most tests are about lending, not joining). */
function signIn(t: ReturnType<typeof convexTest>) {
  return async (who: string, role: "user" | "admin" = "user", opts: { member?: boolean; emailVerified?: boolean } = {}) => {
    const email = `${who}@example.com`;
    const user = t.withIdentity({
      subject: `user_${who}`,
      tokenIdentifier: `test|${who}`,
      name: `${who[0].toUpperCase()}${who.slice(1)} Tester`,
      email,
      emailVerified: opts.emailVerified ?? true,
    });
    const id = await user.mutation(api.users.ensureCurrent, {});
    if (role === "admin") await t.mutation(internal.users.setRole, { email, role: "admin" });
    else if (opts.member !== false) await t.run((ctx) => ctx.db.patch(id, { status: "active", memberSince: Date.now() }));
    return Object.assign(user, { id });
  };
}

async function setup() {
  const t = convexTest(schema, modules);
  const as = signIn(t);
  const alice = await as("alice"); // lender
  const bob = await as("bob"); // borrower
  const carol = await as("carol"); // another neighbour
  const admin = await as("root", "admin");
  const drillId = await alice.mutation(api.tools.create, {
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "Two batteries and a box of bits.",
  });
  return { t, as, alice, bob, carol, admin, drillId };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ConvexError) return (e.data as { code: string }).code;
    throw e;
  }
  return "OK";
}

// ---------------------------------------------------------------------------

describe("public catalogue", () => {
  it("exposes only name + category of available tools — never who owns them", async () => {
    const { t, alice, bob, drillId } = await setup();
    await alice.mutation(api.tools.create, { name: "Ladder", category: "ladders", condition: "fair", description: "Six metres, two sections." });
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: TODAY, endDate: addDays(TODAY, 2) });
    await alice.mutation(api.loans.approve, { loanId });

    const pub = await t.query(api.tools.listPublic, {});
    expect(pub.tools).toEqual([{ name: "Ladder", category: "ladders" }]);
    expect(pub.onLoanCount).toBe(1);
    const raw = JSON.stringify(pub);
    for (const leak of ["alice", "Alice", "bob", "@example.com", "Six metres"]) expect(raw).not.toContain(leak);
  });

  it("requires sign-in for everything else", async () => {
    const { t, drillId } = await setup();
    expect(await code(t.query(api.tools.browse, {}))).toBe("UNAUTHENTICATED");
    expect(await code(t.query(api.tools.get, { toolId: drillId }))).toBe("UNAUTHENTICATED");
  });
});

describe("role-based access, enforced in Convex", () => {
  it("only the owner can edit or delete a listing; outsiders get NOT_FOUND, not FORBIDDEN", async () => {
    const { bob, admin, drillId } = await setup();
    const fields = { toolId: drillId, name: "Mine now", category: "power_tools" as const, condition: "good" as const, description: "Definitely mine now." };
    expect(await code(bob.mutation(api.tools.update, fields))).toBe("NOT_FOUND");
    expect(await code(bob.mutation(api.tools.remove, { toolId: drillId }))).toBe("NOT_FOUND");
    expect(await code(admin.mutation(api.tools.update, fields))).toBe("NOT_FOUND");
  });

  it("only the owner decides on a request — not the borrower, a neighbour, or an admin", async () => {
    const { alice, bob, carol, admin, drillId } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2) });
    expect(await code(bob.mutation(api.loans.approve, { loanId }))).toBe("INVALID_TRANSITION");
    expect(await code(carol.mutation(api.loans.approve, { loanId }))).toBe("NOT_FOUND");
    expect(await code(carol.query(api.loans.get, { loanId }))).toBe("NOT_FOUND");
    expect(await code(admin.mutation(api.loans.approve, { loanId }))).toBe("NOT_FOUND");
    expect(await code(alice.mutation(api.loans.approve, { loanId }))).toBe("OK");
  });

  it("admins can open a loan but never see what the two people wrote on it", async () => {
    const { alice, bob, admin, drillId } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2), message: "Private: I'm away on Friday" });
    await alice.mutation(api.loans.decline, { loanId, note: "Private: it's at my mother's" });

    const seen = await admin.query(api.loans.get, { loanId });
    expect(seen.loan.status).toBe("declined");
    expect(JSON.stringify(seen)).not.toContain("Private:");
    expect(JSON.stringify(await admin.query(api.admin.loans, { paginationOpts: { numItems: 20, cursor: null } }))).not.toContain("Private:");

    const own = await bob.query(api.loans.get, { loanId });
    expect(own.loan).toMatchObject({ message: "Private: I'm away on Friday", decisionNote: "Private: it's at my mother's" });
  });

  it("the UI's buttons come from the same capability check the mutations use", async () => {
    const { alice, bob, drillId } = await setup();
    await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2) });
    const [incoming] = await alice.query(api.loans.incoming, {});
    const [mine] = await bob.query(api.loans.myRequests, {});
    expect(incoming.actions).toEqual(["approve", "decline"]);
    expect(mine.actions).toEqual(["cancel"]);
  });

  it("admin-only functions reject regular users", async () => {
    const { bob, drillId } = await setup();
    expect(await code(bob.query(api.admin.users, {}))).toBe("FORBIDDEN");
    expect(await code(bob.query(api.ops.overview, {}))).toBe("FORBIDDEN");
    expect(await code(bob.mutation(api.admin.removeListing, { toolId: drillId, reason: "Not allowed" }))).toBe("FORBIDDEN");
    expect(await code(bob.mutation(api.admin.setTrustedLender, { userId: bob.id, trusted: true }))).toBe("FORBIDDEN");
  });

  it("admins moderate with a reason, can't badge themselves, and see masked emails", async () => {
    const { bob, admin, alice, drillId } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2) });
    expect(await code(admin.mutation(api.admin.removeListing, { toolId: drillId, reason: "" }))).toBe("INVALID_INPUT");
    expect(await admin.mutation(api.admin.removeListing, { toolId: drillId, reason: "Duplicate listing" })).toEqual({ affectedRequests: 1 });
    const [request] = await bob.query(api.loans.myRequests, {});
    expect(request).toMatchObject({ _id: loanId, status: "declined" });

    expect(await code(admin.mutation(api.admin.setTrustedLender, { userId: admin.id, trusted: true }))).toBe("FORBIDDEN");
    await admin.mutation(api.admin.setTrustedLender, { userId: alice.id, trusted: true });
    const people = await admin.query(api.admin.users, {});
    expect(people.find((p) => p._id === alice.id)).toMatchObject({ trustedLender: true, email: "a••••e@example.com" });
  });

  it("removing a listing closes and counts only what hasn't started; a loan that's out stays open", async () => {
    const { t, alice, bob, carol, admin, drillId } = await setup();
    const out = await bob.mutation(api.loans.request, { toolId: drillId, startDate: TODAY, endDate: addDays(TODAY, 1) });
    await alice.mutation(api.loans.approve, { loanId: out });
    const upcoming = await carol.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 3), endDate: addDays(TODAY, 4) });
    await alice.mutation(api.loans.approve, { loanId: upcoming });
    const pending = await carol.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 6), endDate: addDays(TODAY, 7) });

    expect(await admin.mutation(api.admin.removeListing, { toolId: drillId, reason: "Unsafe tool" })).toEqual({ affectedRequests: 2 });
    const [a, b, c] = await t.run((ctx) => Promise.all([out, upcoming, pending].map((id) => ctx.db.get(id))));
    expect([a?.status, b?.status, c?.status]).toEqual(["approved", "cancelled", "declined"]);
    const entry = await t.run((ctx) => ctx.db.query("auditLog").order("desc").first());
    expect(entry).toMatchObject({ action: "tool.moderated", details: { affectedRequests: 2 } });

    // Only a loan in progress: nothing is closed, so nothing is reported.
    const sawId = await alice.mutation(api.tools.create, { name: "Hand saw", category: "hand_tools", condition: "good", description: "Sharp, with a blade guard." });
    const sawLoan = await bob.mutation(api.loans.request, { toolId: sawId, startDate: TODAY, endDate: TODAY });
    await alice.mutation(api.loans.approve, { loanId: sawLoan });
    expect(await alice.mutation(api.tools.remove, { toolId: sawId })).toEqual({ affectedRequests: 0 });
  });

  it("failure injection is admin-only and refused outside demo deployments", async () => {
    const { bob, admin } = await setup();
    const on = { failureRate: 0.5, corruptSignatures: false, minutes: 5 };
    delete process.env.DEMO_MODE;
    expect(await code(admin.mutation(api.ops.setChaos, on))).toBe("FORBIDDEN");
    expect((await admin.query(api.ops.overview, {})).chaos).toMatchObject({ allowed: false, failureRate: 0 });

    process.env.DEMO_MODE = "true";
    try {
      expect(await code(bob.mutation(api.ops.setChaos, on))).toBe("FORBIDDEN");
      await admin.mutation(api.ops.setChaos, on);
      expect((await admin.query(api.ops.overview, {})).chaos).toMatchObject({ allowed: true, failureRate: 0.5 });
    } finally {
      delete process.env.DEMO_MODE;
    }
  });
});

describe("booking rules", () => {
  it("validates dates, ownership and length", async () => {
    const { alice, bob, drillId } = await setup();
    const req = (startDate: string, endDate: string) => bob.mutation(api.loans.request, { toolId: drillId, startDate, endDate });
    expect(await code(alice.mutation(api.loans.request, { toolId: drillId, startDate: TODAY, endDate: TODAY }))).toBe("INVALID_INPUT");
    expect(await code(req(addDays(TODAY, -1), TODAY))).toBe("INVALID_INPUT");
    expect(await code(req(addDays(TODAY, 3), addDays(TODAY, 1)))).toBe("INVALID_INPUT");
    expect(await code(req(TODAY, addDays(TODAY, 30)))).toBe("INVALID_INPUT"); // 31 days
    expect(await code(req(TODAY, addDays(TODAY, 29)))).toBe("OK"); // 30 days
    expect(await code(req("2026-02-30", "2026-03-01"))).toBe("INVALID_INPUT");
  });

  it("never double-books: approval declines clashing requests and blocks new ones", async () => {
    const { alice, bob, carol, drillId } = await setup();
    const a = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 2), endDate: addDays(TODAY, 4) });
    const b = await carol.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 4), endDate: addDays(TODAY, 6) });
    const c = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 5), endDate: addDays(TODAY, 6) });
    expect(await alice.mutation(api.loans.approve, { loanId: a })).toEqual({ autoDeclined: 1 });

    const carols = await carol.query(api.loans.myRequests, {});
    const bobs = await bob.query(api.loans.myRequests, {});
    expect(carols.find((l) => l._id === b)?.status).toBe("declined"); // shares day 4
    expect(bobs.find((l) => l._id === c)?.status).toBe("pending"); // starts the day after: no clash
    expect(await code(carol.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 3), endDate: addDays(TODAY, 3) }))).toBe("CONFLICT");
  });

  it("returns only after the loan starts; cancels only before", async () => {
    const { alice, bob, drillId } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 2), endDate: addDays(TODAY, 3) });
    await alice.mutation(api.loans.approve, { loanId });
    expect(await code(alice.mutation(api.loans.markReturned, { loanId }))).toBe("INVALID_TRANSITION");

    vi.setSystemTime(new Date("2026-11-06T10:00:00Z"));
    expect(await code(bob.mutation(api.loans.cancel, { loanId }))).toBe("INVALID_TRANSITION");
    expect(await code(alice.mutation(api.loans.markReturned, { loanId }))).toBe("OK");
    expect(await code(alice.mutation(api.loans.markReturned, { loanId }))).toBe("INVALID_TRANSITION");
  });
});

describe("outbound events (Convex → n8n)", () => {
  it("are signed, minimal, and never carry free text", async () => {
    const { t, bob, drillId } = await setup();
    await bob.mutation(api.loans.request, {
      toolId: drillId,
      startDate: addDays(TODAY, 1),
      endDate: addDays(TODAY, 2),
      message: "my phone is 555-0100, call me",
    });
    const captured: { url: string; headers: Record<string, string>; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      captured.push({ url, headers: init.headers as Record<string, string>, body: init.body as string });
      return new Response("{}", { status: 202 });
    });
    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
    await t.action(internal.outbox.deliver, { outboxId: row._id });

    expect(captured).toHaveLength(1);
    const { url, headers, body } = captured[0];
    expect(url).toBe("http://n8n.test/webhook/lendloop-loan-events");
    expect(headers.authorization).toMatch(/^Bearer /);
    expect(headers["idempotency-key"]).toBe(row.eventId);
    expect(verifyRequest({ header: headers[SIGNATURE_HEADER], keyring: parseKeyring(EVENTS_KEYS), audience: AUDIENCES.n8nLoanEvents, body }).ok).toBe(true);

    const payload = JSON.parse(body);
    expect(payload).toMatchObject({ version: 1, type: "loan.requested", recipient: { firstName: "Alice", email: "alice@example.com" }, actor: { firstName: "Bob" } });
    expect(body).not.toContain("555-0100");
    expect(body).not.toContain("bob@example.com"); // the actor's email is never sent
    expect((await t.run((ctx) => ctx.db.get(row._id)))?.status).toBe("delivered");
  });

  it("retry transient failures with backoff, dead-letter permanent ones", async () => {
    const { t, bob, drillId } = await setup();
    await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2) });
    const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());

    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await t.action(internal.outbox.deliver, { outboxId: row._id });
    const retrying = await t.run((ctx) => ctx.db.get(row._id));
    expect(retrying).toMatchObject({ status: "retrying", attempts: 1, lastStatusCode: 503 });
    expect(retrying!.nextAttemptAt).toBeGreaterThan(Date.now());

    vi.setSystemTime(retrying!.nextAttemptAt + 1);
    vi.stubGlobal("fetch", async () => new Response("bad signature", { status: 401 }));
    await t.action(internal.outbox.deliver, { outboxId: row._id });
    expect(await t.run((ctx) => ctx.db.get(row._id))).toMatchObject({ status: "dead", attempts: 2, lastStatusCode: 401 });
  });
});

describe("inbound endpoints (n8n → Convex)", () => {
  async function overdueLoan() {
    const env = await setup();
    const loanId = await env.bob.mutation(api.loans.request, { toolId: env.drillId, startDate: TODAY, endDate: addDays(TODAY, 1) });
    await env.alice.mutation(api.loans.approve, { loanId });
    vi.setSystemTime(new Date("2026-11-08T10:00:00Z")); // 3 days late
    return { ...env, loanId };
  }
  const post = (t: Awaited<ReturnType<typeof setup>>["t"], path: string, audience: string, payload: unknown, sign = true) => {
    const body = JSON.stringify(payload);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (sign) headers[SIGNATURE_HEADER] = signRequest({ keyring: parseKeyring(CALLBACK_KEYS), audience, body });
    return t.fetch(path, { method: "POST", headers, body });
  };

  it("reject unsigned, mis-addressed and forged calls, and count them", async () => {
    const { t } = await overdueLoan();
    expect((await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: "1" }, false)).status).toBe(401);
    expect((await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexReminders, { runId: "1" })).status).toBe(401);
    const forged = await t.fetch("/integrations/n8n/overdue/claim", {
      method: "POST",
      headers: { [SIGNATURE_HEADER]: signRequest({ keyring: parseKeyring("c1:" + "x".repeat(40)), audience: AUDIENCES.convexOverdueClaim, body: "{}" }) },
      body: "{}",
    });
    expect(forged.status).toBe(401);
    const events = await t.run((ctx) => ctx.db.query("securityEvents").collect());
    expect(Object.fromEntries(events.map((e) => [e.kind, e.count]))).toEqual({ missing: 1, bad_signature: 2 });
  });

  it("validate payloads strictly", async () => {
    const { t } = await overdueLoan();
    const res = await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: "1", extra: "nope" });
    expect(res.status).toBe(400);
  });

  it("lease each reminder once, and settle idempotently", async () => {
    const { t, loanId } = await overdueLoan();
    const claim = await (await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: "run-1" })).json();
    expect(claim.items).toHaveLength(1);
    expect(claim.items[0]).toMatchObject({ loanId, daysOverdue: 3, attempt: 1, borrower: { firstName: "Bob", email: "bob@example.com" } });
    expect(Object.keys(claim.items[0].borrower).sort()).toEqual(["email", "firstName"]);

    const second = await (await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: "run-2" })).json();
    expect(second.items).toHaveLength(0); // leased by run-1

    const key = claim.items[0].idempotencyKey;
    const settle = (status: "sent" | "failed") => post(t, "/integrations/n8n/reminders", AUDIENCES.convexReminders, { idempotencyKey: key, status, channel: "email", executionId: "run-1" });
    expect(await (await settle("sent")).json()).toMatchObject({ ok: true, replayed: false });
    expect(await (await settle("sent")).json()).toMatchObject({ ok: true, replayed: true });
    expect((await settle("failed")).status).toBe(409); // "sent" is terminal

    const loan = await t.run((ctx) => ctx.db.get(loanId as Id<"loans">));
    expect(loan?.reminderCount).toBe(1);
    const third = await (await post(t, "/integrations/n8n/overdue/claim", AUDIENCES.convexOverdueClaim, { runId: "run-3" })).json();
    expect(third.items).toHaveLength(0); // already reminded today
  });
});

describe("due-tomorrow heads-up", () => {
  async function approvedLoan(env: Awaited<ReturnType<typeof setup>>, startDate: string, endDate: string) {
    const loanId = await env.bob.mutation(api.loans.request, { toolId: env.drillId, startDate, endDate });
    await env.alice.mutation(api.loans.approve, { loanId });
    return loanId;
  }
  const post = (t: Awaited<ReturnType<typeof setup>>["t"], path: string, audience: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    const headers = { "content-type": "application/json", [SIGNATURE_HEADER]: signRequest({ keyring: parseKeyring(CALLBACK_KEYS), audience, body }) };
    return t.fetch(path, { method: "POST", headers, body });
  };
  const claim = async (t: Awaited<ReturnType<typeof setup>>["t"], runId: string) =>
    (await post(t, "/integrations/n8n/due-soon/claim", AUDIENCES.convexDueSoonClaim, { runId })).json();

  it("leases loans due tomorrow once, with the minimum fields, and settles idempotently", async () => {
    const env = await setup();
    const loanId = await approvedLoan(env, TODAY, addDays(TODAY, 1));
    const first = await claim(env.t, "run-1");
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({ loanId, attempt: 1, dueDate: addDays(TODAY, 1), borrower: { firstName: "Bob", email: "bob@example.com" } });
    expect(first.items[0].idempotencyKey).toBe(`duesoon:${loanId}:${TODAY}`);
    expect(Object.keys(first.items[0]).sort()).toEqual(["attempt", "borrower", "dueDate", "idempotencyKey", "loanId", "loanUrl", "tool"]);

    expect((await claim(env.t, "run-1")).items).toHaveLength(1); // same run retrying its claim
    expect((await claim(env.t, "run-2")).items).toHaveLength(0); // leased by run-1

    const settle = (status: "sent" | "failed") =>
      post(env.t, "/integrations/n8n/reminders", AUDIENCES.convexReminders, { idempotencyKey: first.items[0].idempotencyKey, status, channel: "email", executionId: "run-1" });
    expect(await (await settle("sent")).json()).toMatchObject({ ok: true, replayed: false });
    expect(await (await settle("sent")).json()).toMatchObject({ ok: true, replayed: true });
    expect((await settle("failed")).status).toBe(409);
    expect((await claim(env.t, "run-3")).items).toHaveLength(0); // already sent

    const loan = await env.t.run((ctx) => ctx.db.get(loanId as Id<"loans">));
    expect(loan?.reminderCount ?? 0).toBe(0); // a heads-up isn't an overdue reminder
    const [row] = await env.t.run((ctx) => ctx.db.query("reminders").collect());
    expect(row).toMatchObject({ kind: "due_soon", status: "sent" });
  });

  it("skips loans that don't end tomorrow, or haven't started", async () => {
    const env = await setup();
    await approvedLoan(env, TODAY, addDays(TODAY, 2)); // ends the day after tomorrow
    expect((await claim(env.t, "run-1")).items).toHaveLength(0);
    const env2 = await setup();
    await approvedLoan(env2, addDays(TODAY, 1), addDays(TODAY, 1)); // starts tomorrow
    expect((await claim(env2.t, "run-1")).items).toHaveLength(0);
  });

  it("never hands n8n the address of someone who opted out", async () => {
    const env = await setup();
    await approvedLoan(env, TODAY, addDays(TODAY, 1));
    await env.bob.mutation(api.users.setNotifications, { requests: true, updates: true, messages: true, reminders: false });
    const res = await claim(env.t, "run-1");
    expect(res.items).toHaveLength(0);
    expect(JSON.stringify(res)).not.toContain("bob@example.com");
    expect(await env.t.run((ctx) => ctx.db.query("reminders").collect())).toHaveLength(0); // no lease taken
    await env.bob.mutation(api.users.setNotifications, { requests: true, updates: true, messages: true, reminders: true });
    expect((await claim(env.t, "run-2")).items).toHaveLength(1); // opting back in works
  });

  it("is on by default, and an unsigned or mis-addressed call is refused", async () => {
    const env = await setup();
    expect((await env.bob.query(api.users.me, {}))?.notify.reminders).toBe(true);
    const body = JSON.stringify({ runId: "x" });
    const wrong = await env.t.fetch("/integrations/n8n/due-soon/claim", {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signRequest({ keyring: parseKeyring(CALLBACK_KEYS), audience: AUDIENCES.convexOverdueClaim, body }) },
      body,
    });
    expect(wrong.status).toBe(401);
  });
});

describe("audit log", () => {
  it("records actions in a verifiable chain and catches tampering", async () => {
    const { t, admin, bob, alice, drillId } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drillId, startDate: addDays(TODAY, 1), endDate: addDays(TODAY, 2) });
    await alice.mutation(api.loans.approve, { loanId });
    const verdict = await admin.query(api.ops.verifyAudit, {});
    expect(verdict.ok).toBe(true);

    const entries = await t.run((ctx) => ctx.db.query("auditLog").collect());
    const target = entries.find((e) => e.action === "loan.approved")!;
    await t.run((ctx) => ctx.db.patch(target._id, { actorRole: "admin" }));
    expect(await admin.query(api.ops.verifyAudit, {})).toMatchObject({ ok: false, brokenAtSeq: target.seq });
  });
});

describe("chat alerts (Convex → Slack/Discord, independent of n8n)", () => {
  afterEach(() => {
    delete process.env.ALERT_WEBHOOK_URL;
  });
  const scheduledChatPosts = (t: ReturnType<typeof convexTest>) =>
    t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("postToChat")));

  it("post once when an alert opens, not on every re-check", async () => {
    const HOOK = "https://hooks.example.test/T000/B000";
    process.env.ALERT_WEBHOOK_URL = HOOK;
    const sent: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, body: init.body as string });
      return new Response("ok", { status: 200 });
    });
    // Only count posts to the chat webhook: other scheduled work may also call fetch.
    const posted = () => sent.filter((s) => s.url === HOOK);

    const t = convexTest(schema, modules);
    await t.mutation(internal.monitoring.check, {}); // no reminder run ever reported → alert opens
    await t.mutation(internal.monitoring.check, {});
    const posts = await scheduledChatPosts(t);
    expect(posts).toHaveLength(1);
    expect(posts[0].args[0]).toMatchObject({ kind: "reminder_workflow_silent" });

    // The scheduled action runs on its own; wait for it to land.
    await vi.waitFor(() => expect(posted()).toHaveLength(1));
    await t.finishInProgressScheduledFunctions();
    expect(posted()).toHaveLength(1);
    const body = JSON.parse(posted()[0].body);
    expect(body.text).toContain("reminder_workflow_silent");
    expect(body.text).toContain("http://app.test/admin");
    expect(body.content).toBe(body.text); // Discord reads `content`, Slack reads `text`
  });

  it("stay quiet without an https webhook, and leave n8n's own failures to n8n", async () => {
    const t = convexTest(schema, modules);
    process.env.ALERT_WEBHOOK_URL = "http://plain-http.example.test/hook";
    await t.mutation(internal.monitoring.check, {});
    expect(await scheduledChatPosts(t)).toHaveLength(0);

    process.env.ALERT_WEBHOOK_URL = "https://hooks.example.test/T000/B000";
    await t.run(async (ctx) => {
      const { raiseAlert } = await import("../convex/lib/alerts");
      await raiseAlert(ctx, "workflow_failure", "n8n workflow failed");
    });
    expect(await scheduledChatPosts(t)).toHaveLength(0);
  });
});
