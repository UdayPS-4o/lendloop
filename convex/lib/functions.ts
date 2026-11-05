import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import type { Doc } from "../_generated/dataModel";
import { mutation, query, type QueryCtx } from "../_generated/server";
import type { MemberStatus } from "./domain";
import { forbidden, notAMember, unauthenticated } from "./errors";
import type { Actor } from "./policy";

/**
 * Authenticated function builders. Every public function in this codebase is
 * built from one of these (or is explicitly public, like tools.listPublic),
 * so authentication — and membership — can't be forgotten on a new endpoint.
 *
 *   viewerQuery / viewerMutation → signed in, any membership status
 *                                  (join flow, own account, data export/delete)
 *   userQuery / userMutation     → signed in AND an active member
 *   adminQuery / adminMutation   → active member with role === "admin"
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

/** Records created before membership existed have no status: they're members. */
export function memberStatus(user: Pick<Doc<"users">, "status"> | null | undefined): MemberStatus | null {
  if (!user) return null;
  return user.status ?? "active";
}

export const isActiveMember = (user: Pick<Doc<"users">, "status"> | null | undefined) => memberStatus(user) === "active";

export function toActor(user: Doc<"users">): Actor {
  return { id: user._id, role: user.role };
}

async function requireViewer(ctx: QueryCtx) {
  const user = await getViewer(ctx);
  if (!user || memberStatus(user) === "left") throw unauthenticated();
  return { user, actor: toActor(user) };
}

async function requireMember(ctx: QueryCtx) {
  const auth = await requireViewer(ctx);
  if (!isActiveMember(auth.user)) throw notAMember();
  return auth;
}

async function requireAdmin(ctx: QueryCtx) {
  const auth = await requireMember(ctx);
  if (auth.user.role !== "admin") throw forbidden("Admins only.");
  return auth;
}

export const viewerQuery = customQuery(query, customCtx(requireViewer));
export const viewerMutation = customMutation(mutation, customCtx(requireViewer));
export const userQuery = customQuery(query, customCtx(requireMember));
export const userMutation = customMutation(mutation, customCtx(requireMember));
export const adminQuery = customQuery(query, customCtx(requireAdmin));
export const adminMutation = customMutation(mutation, customCtx(requireAdmin));

/** Throw FORBIDDEN unless the policy check passed. */
export function authorize(allowed: boolean, message?: string): asserts allowed {
  if (!allowed) throw forbidden(message);
}
