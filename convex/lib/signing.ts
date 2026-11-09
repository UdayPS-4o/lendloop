import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * LendLoop webhook signature scheme, v1.
 *
 *   X-LendLoop-Signature: t=<unix seconds>,kid=<key id>,v1=<hex hmac-sha256>
 *
 * The MAC covers:  "lendloop-v1\n" + t + "\n" + audience + "\n" + rawBody
 *
 * - `t` bounds replay to a ±5 minute window; idempotency keys close the rest.
 * - `audience` binds the signature to one endpoint, so a payload signed for
 *   "n8n:loan-events" can never be replayed against "convex:reminders".
 * - `kid` enables zero-downtime key rotation: the first key in a keyring signs,
 *   every key in the keyring verifies.
 * - Each direction (Convex→n8n, n8n→Convex) uses its own keyring, so a leaked
 *   receiver key cannot be used to forge traffic in the other direction.
 *
 * Pure TypeScript (no Node or Web Crypto dependency) so the exact same code
 * runs in Convex queries/mutations/actions, in Vitest and in scripts. The n8n
 * Code nodes re-implement the same 10 lines with node:crypto.
 */

export const SIGNATURE_HEADER = "x-lendloop-signature";
export const SIGNATURE_PREFIX = "lendloop-v1";
export const MAX_SKEW_SECONDS = 300;
const MIN_SECRET_LENGTH = 32;

export const AUDIENCES = {
  n8nLoanEvents: "n8n:loan-events",
  n8nOverdueRun: "n8n:overdue-run",
  convexOverdueClaim: "convex:overdue-claim",
  convexDueSoonClaim: "convex:duesoon-claim",
  convexReminders: "convex:reminders",
  convexReceipts: "convex:receipts",
  convexFailures: "convex:failures",
  convexRuns: "convex:runs",
} as const;
export type Audience = (typeof AUDIENCES)[keyof typeof AUDIENCES];

export type SigningKey = { kid: string; secret: string };

/**
 * Parse "kid:secret,kid:secret". The first entry is the active signing key.
 * Throws on weak or malformed configuration — misconfiguration should fail
 * loudly at the first request, not silently accept weak keys.
 */
export function parseKeyring(raw: string | undefined): SigningKey[] {
  if (!raw || !raw.trim()) throw new Error("Signing keyring is not configured");
  const keys = raw.split(",").map((entry) => {
    const idx = entry.indexOf(":");
    if (idx <= 0) throw new Error("Keyring entries must look like kid:secret");
    const kid = entry.slice(0, idx).trim();
    const secret = entry.slice(idx + 1).trim();
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(kid)) throw new Error(`Invalid key id "${kid}"`);
    if (secret.length < MIN_SECRET_LENGTH) {
      throw new Error(`Key "${kid}" is shorter than ${MIN_SECRET_LENGTH} characters`);
    }
    return { kid, secret };
  });
  if (new Set(keys.map((k) => k.kid)).size !== keys.length) {
    throw new Error("Duplicate key ids in keyring");
  }
  return keys;
}

export function signingString(t: number, audience: string, body: string): string {
  return `${SIGNATURE_PREFIX}\n${t}\n${audience}\n${body}`;
}

export function hmacHex(secret: string, message: string): string {
  return bytesToHex(hmac(sha256, utf8ToBytes(secret), utf8ToBytes(message)));
}

export function sha256Hex(message: string): string {
  return bytesToHex(sha256(utf8ToBytes(message)));
}

/** Constant-time comparison for equal-length hex strings. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function signRequest(opts: {
  keyring: SigningKey[];
  audience: string;
  body: string;
  nowMs?: number;
}): string {
  const [active] = opts.keyring;
  const t = Math.floor((opts.nowMs ?? Date.now()) / 1000);
  const mac = hmacHex(active.secret, signingString(t, opts.audience, opts.body));
  return `t=${t},kid=${active.kid},v1=${mac}`;
}

export type VerifyFailure = "missing" | "malformed" | "unknown_key" | "stale" | "bad_signature";
export type VerifyResult =
  | { ok: true; kid: string; t: number }
  | { ok: false; reason: VerifyFailure };

export function parseSignatureHeader(
  header: string | null | undefined,
): { t: number; kid: string; v1: string } | null {
  if (!header) return null;
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const idx = piece.indexOf("=");
    if (idx <= 0) return null;
    parts.set(piece.slice(0, idx).trim(), piece.slice(idx + 1).trim());
  }
  const t = Number(parts.get("t"));
  const kid = parts.get("kid");
  const v1 = parts.get("v1");
  if (!Number.isInteger(t) || !kid || !v1 || !/^[0-9a-f]{64}$/.test(v1)) return null;
  return { t, kid, v1 };
}

export function verifyRequest(opts: {
  header: string | null | undefined;
  keyring: SigningKey[];
  audience: string;
  body: string;
  nowMs?: number;
}): VerifyResult {
  if (!opts.header) return { ok: false, reason: "missing" };
  const parsed = parseSignatureHeader(opts.header);
  if (!parsed) return { ok: false, reason: "malformed" };
  const now = Math.floor((opts.nowMs ?? Date.now()) / 1000);
  if (Math.abs(now - parsed.t) > MAX_SKEW_SECONDS) return { ok: false, reason: "stale" };
  const key = opts.keyring.find((k) => k.kid === parsed.kid);
  if (!key) return { ok: false, reason: "unknown_key" };
  const expected = hmacHex(key.secret, signingString(parsed.t, opts.audience, opts.body));
  if (!timingSafeEqual(expected, parsed.v1)) return { ok: false, reason: "bad_signature" };
  return { ok: true, kid: parsed.kid, t: parsed.t };
}

/**
 * Deterministic JSON (sorted keys) for hashing structured data, e.g. the
 * audit-log hash chain and idempotency request fingerprints.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}
