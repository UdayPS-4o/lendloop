// @vitest-environment node
/**
 * Runs the *generated* n8n Code nodes (from n8n/workflows/*.json, exactly what
 * n8n imports) against convex/lib/signing.ts. If the two HMAC implementations
 * ever drift, or an escaping rule regresses, this fails before n8n does.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIENCES, SIGNATURE_HEADER, parseKeyring, signRequest, verifyRequest } from "../convex/lib/signing";

const require = createRequire(import.meta.url);
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const EVENTS = "e1:" + "e".repeat(40);
const CALLBACK = "c1:" + "c".repeat(40);
const env = { LENDLOOP_EVENTS_SIGNING_KEYS: EVENTS, LENDLOOP_CALLBACK_SIGNING_KEYS: CALLBACK, LENDLOOP_APP_URL: "http://app.test" };
const quiet = { log() {}, warn() {}, error() {} };

function nodeCode(workflow: string, name: string): string {
  const wf = JSON.parse(readFileSync(join(__dirname, "..", "n8n", "workflows", workflow), "utf8"));
  const node = wf.nodes.find((n: { name: string }) => n.name === name);
  if (!node) throw new Error(`No node "${name}" in ${workflow}`);
  return node.parameters.jsCode;
}

type Ctx = { json?: unknown; input?: unknown; raw?: string; nodes?: Record<string, unknown>; executionId?: string };
async function run(workflow: string, name: string, ctx: Ctx = {}) {
  const fn = new AsyncFunction("$json", "$input", "$env", "$execution", "$", "require", "console", nodeCode(workflow, name));
  const self = { helpers: { getBinaryDataBuffer: async () => Buffer.from(ctx.raw ?? "", "utf8") } };
  const $input = { first: () => ({ json: ctx.input ?? {} }), all: () => [{ json: ctx.input ?? {} }] };
  const $ = (node: string) => ({ item: { json: ctx.nodes?.[node] }, first: () => ({ json: ctx.nodes?.[node] }) });
  return fn.call(self, ctx.json ?? {}, $input, env, { id: ctx.executionId ?? "77" }, $, require, quiet);
}

const event = {
  version: 1,
  eventId: "8f14e45f-ceea-467a-9f1b-6c2d3a8f1f00",
  type: "loan.requested",
  occurredAt: "2026-11-04T10:00:00.000Z",
  traceId: "0af7651916cd43dd8448eb211c80319c",
  community: { name: "Elm Street Tool Library" },
  recipient: { firstName: "Alice", email: "alice@example.com" },
  actor: { firstName: "Bob" },
  tool: { name: "Cordless drill" },
  loan: { id: "jh7abc", startDate: "2026-11-12", endDate: "2026-11-14", url: "http://app.test/loans/jh7abc" },
  url: "http://app.test/loans/jh7abc",
};

describe("Convex signs → n8n verifies", () => {
  const raw = JSON.stringify(event);
  const signed = (body = raw, audience: string = AUDIENCES.n8nLoanEvents, nowMs?: number) =>
    signRequest({ keyring: parseKeyring(EVENTS), audience, body, nowMs });
  const verifyNode = (header: string, body = raw) =>
    run("loan-event-notifications.json", "Verify signature", { input: { headers: { [SIGNATURE_HEADER]: header } }, raw: body });

  it("accepts a genuine event", async () => {
    const [out] = await verifyNode(signed());
    expect(out.json).toMatchObject({ valid: true, eventId: event.eventId, keyId: "e1" });
  });
  it("rejects a modified body", async () => {
    const [out] = await verifyNode(signed(), raw.replace("Cordless drill", "Free drill"));
    expect(out.json).toEqual({ valid: false, reason: "bad_signature" });
  });
  it("rejects a signature meant for another endpoint", async () => {
    const [out] = await verifyNode(signed(raw, AUDIENCES.n8nOverdueRun));
    expect(out.json).toEqual({ valid: false, reason: "bad_signature" });
  });
  it("rejects a replay older than five minutes", async () => {
    const [out] = await verifyNode(signed(raw, AUDIENCES.n8nLoanEvents, Date.now() - 10 * 60_000));
    expect(out.json).toEqual({ valid: false, reason: "stale" });
  });
});

describe("n8n signs → Convex verifies", () => {
  const check = (out: { body: string; signature: string }, audience: string) =>
    verifyRequest({ header: out.signature, keyring: parseKeyring(CALLBACK), audience, body: out.body });

  it("overdue claim", async () => {
    const [out] = await run("overdue-reminders.json", "Sign claim", { executionId: "901" });
    expect(JSON.parse(out.json.body)).toEqual({ runId: "901" });
    expect(check(out.json, AUDIENCES.convexOverdueClaim).ok).toBe(true);
    expect(check(out.json, AUDIENCES.convexReminders).ok).toBe(false);
  });

  it("due-tomorrow claim and run summary", async () => {
    const [claim] = await run("due-soon-reminders.json", "Sign claim", { executionId: "902" });
    expect(JSON.parse(claim.json.body)).toEqual({ runId: "902" });
    expect(check(claim.json, AUDIENCES.convexDueSoonClaim).ok).toBe(true);
    expect(check(claim.json, AUDIENCES.convexOverdueClaim).ok).toBe(false); // can't be replayed against the overdue claim

    const [summary] = await run("due-soon-reminders.json", "Summarize run", {
      nodes: { "Claim due-soon loans": { items: [{}, {}] }, "Sign claim": { startedAt: 1700000000000 } },
    });
    expect(JSON.parse(summary.json.body)).toMatchObject({ workflow: "due-soon-reminders", claimed: 2, sent: 0, failed: 0 });
    expect(check(summary.json, AUDIENCES.convexRuns).ok).toBe(true);
  });

  it("delivery receipt", async () => {
    const out = await run("loan-event-notifications.json", "Sign receipt", { nodes: { "Compose notification": { eventId: event.eventId, channel: "email" } } });
    expect(JSON.parse(out.json.body)).toEqual({ eventId: event.eventId, channel: "email", executionId: "77" });
    expect(check(out.json, AUDIENCES.convexReceipts).ok).toBe(true);
  });

  it("error report, with email addresses scrubbed", async () => {
    const [out] = await run("error-handler.json", "Build redacted report", {
      json: { execution: { id: 5, error: { message: "SMTP rejected bob@example.com: mailbox full" }, lastNodeExecuted: "Send email" }, workflow: { name: "LendLoop · Notify" } },
    });
    expect(out.json.report).toEqual({ executionId: "5", workflow: "LendLoop · Notify", node: "Send email", message: "SMTP rejected [email]: mailbox full" });
    expect(out.json.body).not.toContain("bob@example.com");
    expect(check(out.json, AUDIENCES.convexFailures).ok).toBe(true);
  });
});

describe("email composition", () => {
  it("escapes user-supplied text, blocks header injection and unsafe links", async () => {
    const hostile = {
      ...event,
      actor: { firstName: "Eve\r\nBcc: everyone@evil.test" },
      tool: { name: '<img src=x onerror="alert(1)">' },
      community: { name: "<script>x</script>" },
      loan: { ...event.loan, url: "javascript:alert(1)" },
      url: "javascript:alert(1)",
    };
    const out = await run("loan-event-notifications.json", "Compose notification", { json: { event: hostile } });
    expect(out.json.subject).not.toMatch(/[\r\n]/);
    expect(out.json.html).not.toContain("<img");
    expect(out.json.html).toContain("&lt;img");
    expect(out.json.html).not.toContain("javascript:");
    expect(out.json.html).not.toContain("<script>");
    expect(out.json.text).toContain("http://app.test");
    expect(out.json.to).toBe("alice@example.com");
  });

  it("due-tomorrow heads-up: escaped, one-line subject, safe link, only the borrower's address", async () => {
    const item = {
      idempotencyKey: "duesoon:jh7abc:2026-11-04",
      community: "<b>Street</b>",
      borrower: { firstName: "Bob\r\nBcc: x@evil.test", email: "bob@example.com" },
      tool: { name: '<img src=x onerror="alert(1)">' },
      dueDate: "2026-11-05",
      loanUrl: "javascript:alert(1)",
    };
    const out = await run("due-soon-reminders.json", "Compose reminder", { json: item });
    expect(out.json).toMatchObject({ idempotencyKey: item.idempotencyKey, channel: "email", to: "bob@example.com" });
    expect(out.json.subject).not.toMatch(/[\r\n]/);
    expect(out.json.html).not.toContain("<img");
    expect(out.json.html).not.toContain("javascript:");
    expect(out.json.html).toContain("Settings");
    expect(out.json.text).toContain("http://app.test");
    const noEmail = await run("due-soon-reminders.json", "Compose reminder", { json: { ...item, borrower: { firstName: "Bob", email: null } } });
    expect(noEmail.json.channel).toBe("log");
  });

  it("only ever mails the recipient, and carries the reference id", async () => {
    const out = await run("loan-event-notifications.json", "Compose notification", { json: { event } });
    expect(out.json).toMatchObject({ eventId: event.eventId, channel: "email", to: "alice@example.com", subject: "Bob would like to borrow your Cordless drill" });
    expect(out.json.text).toContain("Ref 0af7651916cd43dd");
    expect(out.json.text).toContain("http://app.test/settings");
  });

  it("covers every event Convex can send, including membership events without a loan", async () => {
    const membership = { ...event, tool: null, loan: null, url: "http://app.test/admin/people" };
    const cases: [string, object, RegExp][] = [
      ["loan.message", event, /^Bob sent you a message about the Cordless drill$/],
      ["member.requested", { ...membership, type: "member.requested" }, /^Bob asked to join Elm Street Tool Library$/],
      ["member.approved", { ...membership, type: "member.approved", actor: null }, /^You're in: welcome to Elm Street Tool Library$/],
    ];
    for (const [type, e, subject] of cases) {
      const out = await run("loan-event-notifications.json", "Compose notification", { json: { event: { ...e, type } } });
      expect(out.json.subject).toMatch(subject);
      expect(out.json.html).not.toContain("undefined");
    }
  });

  it("accepts membership events, rejects loan events with no loan", async () => {
    const verify = (payload: object) => {
      const raw = JSON.stringify(payload);
      const header = signRequest({ keyring: parseKeyring(EVENTS), audience: AUDIENCES.n8nLoanEvents, body: raw });
      return run("loan-event-notifications.json", "Verify signature", { input: { headers: { [SIGNATURE_HEADER]: header } }, raw });
    };
    const [ok] = await verify({ ...event, type: "member.approved", tool: null, loan: null });
    expect(ok.json.valid).toBe(true);
    const [bad] = await verify({ ...event, type: "loan.approved", loan: null });
    expect(bad.json).toMatchObject({ valid: false, reason: "invalid_payload" });
  });
});
