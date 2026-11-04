import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import type { Doc } from "../_generated/dataModel";
import { mutation, query, type QueryCtx } from "../_generated/server";
import { forbidden, unauthenticated } from "./errors";
import type { Actor } from "./policy";

/**
 * Authenticated function builders. Every public function in this codebase is
 * built from one of these (or is explicitly public, like tools.listPublic),
 * so authentication can't be forgotten on a new endpoint.
 *
 *   userQuery / userMutation   → ctx.user, ctx.actor   (signed in)
 *   adminQuery / adminMutation → same, and role === "admin"
 *
 * Authorization for a *specific resource* is then a call to `policy.*` inside
 * the handler, because it depends on the resource being loaded.
 */

export async function getViewer(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export function toActor(user: Doc<"users">): Actor {
  return { id: user._id, role: user.role };
}

async function requireUser(ctx: QueryCtx) {
  const user = await getViewer(ctx);
  if (!user) throw unauthenticated();
  return { user, actor: toActor(user) };
}

async function requireAdmin(ctx: QueryCtx) {
  const auth = await requireUser(ctx);
  if (auth.user.role !== "admin") throw forbidden("Admins only.");
  return auth;
}

export const userQuery = customQuery(query, customCtx(requireUser));
export const userMutation = customMutation(mutation, customCtx(requireUser));
export const adminQuery = customQuery(query, customCtx(requireAdmin));
export const adminMutation = customMutation(mutation, customCtx(requireAdmin));

/** Throw FORBIDDEN unless the policy check passed. */
export function authorize(allowed: boolean, message?: string): asserts allowed {
  if (!allowed) throw forbidden(message);
}
