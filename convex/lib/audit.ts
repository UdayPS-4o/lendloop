import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { canonicalJson, sha256Hex } from "./signing";

/**
 * Tamper-evident audit log.
 *
 * Each entry stores hash = sha256(canonicalJson(entry without hash)), and the
 * entry includes the previous entry's hash. Rewriting or deleting any row
 * breaks every hash after it, which `verifyChain` detects. In production the
 * head hash is periodically anchored somewhere the app can't write to (e.g.
 * S3 Object Lock / CloudTrail Lake), which turns "detectable" into "provable".
 *
 * Details must never contain PII (emails, free text). Use ids.
 */
export const GENESIS_HASH = "0".repeat(64);

type Detail = string | number | boolean | null;

export async function audit(
  ctx: MutationCtx,
  entry: {
    actor: Doc<"users"> | null;
    action: string;
    targetType: string;
    targetId: string;
    details?: Record<string, Detail>;
  },
) {
  const head = await ctx.db.query("auditLog").withIndex("by_seq").order("desc").first();
  const body = {
    seq: (head?.seq ?? 0) + 1,
    actorId: entry.actor?._id,
    actorRole: entry.actor?.role ?? "system",
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    details: entry.details,
    at: Date.now(),
    prevHash: head?.hash ?? GENESIS_HASH,
  };
  await ctx.db.insert("auditLog", { ...body, hash: hashEntry(body) });
}

export function hashEntry(body: Omit<Doc<"auditLog">, "_id" | "_creationTime" | "hash">) {
  return sha256Hex(canonicalJson(body));
}

export type ChainVerification =
  | { ok: true; checked: number; headHash: string }
  | { ok: false; checked: number; brokenAtSeq: number; reason: string };

/** Verify a contiguous, seq-ordered run of entries. */
export function verifyChain(
  entries: Doc<"auditLog">[],
  expectedPrevHash: string = GENESIS_HASH,
): ChainVerification {
  let prev = expectedPrevHash;
  let expectedSeq = entries[0]?.seq ?? 1;
  for (const e of entries) {
    const { _id, _creationTime, hash, ...body } = e;
    void _id;
    void _creationTime;
    if (e.seq !== expectedSeq) {
      return { ok: false, checked: e.seq, brokenAtSeq: expectedSeq, reason: "Missing entry (gap in sequence)" };
    }
    if (e.prevHash !== prev) {
      return { ok: false, checked: e.seq, brokenAtSeq: e.seq, reason: "Link to previous entry is broken" };
    }
    if (hashEntry(body) !== hash) {
      return { ok: false, checked: e.seq, brokenAtSeq: e.seq, reason: "Entry contents were modified" };
    }
    prev = hash;
    expectedSeq++;
  }
  return { ok: true, checked: entries.length, headHash: prev };
}
