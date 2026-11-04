import { describe, expect, it } from "vitest";
import { AUDIENCES, canonicalJson, parseKeyring, signRequest, verifyRequest } from "../convex/lib/signing";

const K1 = "k1:" + "a".repeat(40);
const K2 = "k2:" + "b".repeat(40);
const body = JSON.stringify({ runId: "42" });
const now = Date.UTC(2026, 10, 4, 12);

function sign(keyring = K1, audience: string = AUDIENCES.convexOverdueClaim, b = body, nowMs = now) {
  return signRequest({ keyring: parseKeyring(keyring), audience, body: b, nowMs });
}
function verify(header: string | null, opts: { keyring?: string; audience?: string; body?: string; nowMs?: number } = {}) {
  return verifyRequest({
    header,
    keyring: parseKeyring(opts.keyring ?? K1),
    audience: opts.audience ?? AUDIENCES.convexOverdueClaim,
    body: opts.body ?? body,
    nowMs: opts.nowMs ?? now,
  });
}

describe("request signatures (v1)", () => {
  it("accepts a correctly signed request", () => {
    expect(verify(sign())).toEqual({ ok: true, kid: "k1", t: Math.floor(now / 1000) });
  });

  it.each([
    ["missing header", null, {}, "missing"],
    ["garbage header", "nope", {}, "malformed"],
    ["one byte of the body changed", sign(), { body: body.replace("42", "43") }, "bad_signature"],
    ["replayed to another endpoint (audience)", sign(), { audience: AUDIENCES.convexReminders }, "bad_signature"],
    ["older than 5 minutes", sign(), { nowMs: now + 301_000 }, "stale"],
    ["from the future", sign(), { nowMs: now - 301_000 }, "stale"],
    ["signed with a retired key", sign(K2), { keyring: K1 }, "unknown_key"],
  ] as const)("rejects: %s", (_name, header, opts, reason) => {
    expect(verify(header, opts)).toEqual({ ok: false, reason });
  });

  it("supports zero-downtime rotation: new key signs, old key still verifies", () => {
    const rotated = `${K2},${K1}`;
    expect(sign(rotated)).toContain("kid=k2");
    expect(verify(sign(K1), { keyring: rotated }).ok).toBe(true);
    expect(verify(sign(rotated), { keyring: rotated }).ok).toBe(true);
  });

  it("refuses weak or malformed keyrings loudly", () => {
    expect(() => parseKeyring(undefined)).toThrow(/not configured/);
    expect(() => parseKeyring("k1:short")).toThrow(/shorter than/);
    expect(() => parseKeyring("nocolon")).toThrow(/kid:secret/);
    expect(() => parseKeyring(`${K1},${K1}`)).toThrow(/Duplicate/);
  });
});

describe("canonicalJson", () => {
  it("is independent of key order", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe(canonicalJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }));
  });
});
