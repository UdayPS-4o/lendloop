import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { GENESIS_HASH, hashEntry, verifyChain } from "../convex/lib/audit";

function chain(n: number): Doc<"auditLog">[] {
  const out: Doc<"auditLog">[] = [];
  let prev = GENESIS_HASH;
  for (let seq = 1; seq <= n; seq++) {
    const body = { seq, actorRole: "user" as const, action: `act.${seq}`, targetType: "loan", targetId: `l${seq}`, at: 1000 + seq, prevHash: prev, details: { n: seq } };
    const hash = hashEntry(body);
    out.push({ _id: `a${seq}` as Id<"auditLog">, _creationTime: seq, ...body, hash });
    prev = hash;
  }
  return out;
}

describe("audit hash chain", () => {
  it("verifies an untouched chain", () => {
    const entries = chain(5);
    expect(verifyChain(entries)).toEqual({ ok: true, checked: 5, headHash: entries[4].hash });
  });

  it("detects an edited entry", () => {
    const entries = chain(5);
    entries[2] = { ...entries[2], details: { n: 999 } };
    expect(verifyChain(entries)).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "Entry contents were modified" });
  });

  it("detects an edit that also recomputes its own hash (the next link breaks)", () => {
    const entries = chain(5);
    const { _id, _creationTime, hash, ...body } = entries[1];
    void _id; void _creationTime; void hash;
    const forged = { ...body, action: "forged" };
    entries[1] = { ...entries[1], action: "forged", hash: hashEntry(forged) };
    expect(verifyChain(entries)).toMatchObject({ ok: false, brokenAtSeq: 3, reason: "Link to previous entry is broken" });
  });

  it("detects a deleted entry", () => {
    const entries = chain(5);
    entries.splice(3, 1);
    expect(verifyChain(entries)).toMatchObject({ ok: false, brokenAtSeq: 4, reason: "Missing entry (gap in sequence)" });
  });
});
