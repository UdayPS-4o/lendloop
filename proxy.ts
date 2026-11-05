import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Route protection (Next.js 16 "proxy", formerly middleware).
 *
 * This is a UX layer — it sends signed-out visitors to sign in instead of
 * rendering an empty shell. It is NOT the security boundary: every Convex
 * function authenticates and authorizes on its own (convex/lib/functions.ts,
 * convex/lib/policy.ts), so data stays protected even if a route is missed here.
 */
const isProtected = createRouteMatcher([
  "/board(.*)",
  "/tools(.*)",
  "/listings(.*)",
  "/requests(.*)",
  "/incoming(.*)",
  "/loans(.*)",
  "/admin(.*)",
  "/settings(.*)",
  "/neighbours(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtected(req)) await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next internals and static files unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
