import type { AuthConfig } from "convex/server";

/**
 * Convex trusts JWTs issued by our Clerk instance for the "convex" audience.
 * Set CLERK_JWT_ISSUER_DOMAIN in the Convex deployment environment
 * (Clerk Dashboard → Configure → Integrations → Convex → "Frontend API URL").
 */
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
