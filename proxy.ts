import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { type NextFetchEvent, type NextRequest, NextResponse, userAgent } from "next/server";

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

/** The pages anyone can read, exactly. */
const isPublicPage = createRouteMatcher(["/", "/guidelines", "/privacy", "/join"]);

const withClerk = clerkMiddleware(async (auth, req) => {
  if (isProtected(req)) await auth.protect();
});

/**
 * On a Clerk development instance, a first visit bounces through Clerk to pick up
 * a cookie. Search and link-preview bots don't keep cookies, so they'd loop
 * forever: let them read the public pages directly. Every other request goes
 * through Clerk, and claiming to be a bot opens nothing that isn't already public.
 */
export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (isPublicPage(req) && userAgent(req).isBot) return NextResponse.next();
  return withClerk(req, event);
}

export const config = {
  matcher: [
    // Skip Next internals, robots.txt, the sitemap, and static files unless found in search params.
    "/((?!_next|robots\\.txt$|sitemap\\.xml$|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
