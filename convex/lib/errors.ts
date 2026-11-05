import { ConvexError } from "convex/values";

/**
 * Typed application errors. Every rejection carries a stable machine code so
 * the client can react (e.g. redirect on UNAUTHENTICATED) without parsing
 * strings, and so we never leak internals in error messages.
 */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CONFLICT"
  | "INVALID_TRANSITION"
  | "RATE_LIMITED"
  | "NOT_A_MEMBER";

export type AppErrorData = { code: ErrorCode; message: string };

export function appError(code: ErrorCode, message: string) {
  return new ConvexError<AppErrorData>({ code, message });
}

export const unauthenticated = () =>
  appError("UNAUTHENTICATED", "Please sign in to continue.");
export const forbidden = (message = "You don't have permission to do that.") =>
  appError("FORBIDDEN", message);
/** Used for both "missing" and "exists but not yours" to avoid id probing. */
export const notFound = (what = "Item") => appError("NOT_FOUND", `${what} not found.`);
export const invalid = (message: string) => appError("INVALID_INPUT", message);
export const conflict = (message: string) => appError("CONFLICT", message);
export const notAMember = () =>
  appError("NOT_A_MEMBER", "Join the community to do that.");
