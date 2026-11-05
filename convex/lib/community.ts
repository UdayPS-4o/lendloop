import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { DEFAULT_GUIDELINES } from "./domain";

/** A fresh deployment works before an admin has configured anything. */
export const COMMUNITY_DEFAULTS = {
  name: "LendLoop",
  tagline: "Borrow what you need. Lend what you don't.",
  joinPolicy: "approval" as const,
  guidelines: DEFAULT_GUIDELINES,
};

export type Community = Omit<Doc<"community">, "_id" | "_creationTime" | "updatedAt" | "updatedBy" | "inviteCode"> & {
  inviteCode: string | null;
};

export async function getCommunity(ctx: QueryCtx): Promise<Community> {
  const row = await ctx.db.query("community").first();
  if (!row) return { ...COMMUNITY_DEFAULTS, inviteCode: null, contactEmail: undefined };
  return {
    name: row.name,
    tagline: row.tagline,
    joinPolicy: row.joinPolicy,
    inviteCode: row.inviteCode,
    contactEmail: row.contactEmail,
    guidelines: row.guidelines,
  };
}

/** Create the singleton on first write (e.g. the first invite link). */
export async function ensureCommunity(ctx: MutationCtx): Promise<Doc<"community">> {
  const row = await ctx.db.query("community").first();
  if (row) return row;
  const id = await ctx.db.insert("community", { ...COMMUNITY_DEFAULTS, inviteCode: newInviteCode(), updatedAt: Date.now() });
  return (await ctx.db.get(id))!;
}

/** 16 chars from a 31-symbol alphabet ≈ 79 bits: unguessable, still typeable. */
export function newInviteCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i
  const limit = 256 - (256 % alphabet.length); // rejection sampling: no modulo bias
  let out = "";
  while (out.length < 16) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    for (const b of bytes) if (b < limit && out.length < 16) out += alphabet[b % alphabet.length];
  }
  return out;
}
