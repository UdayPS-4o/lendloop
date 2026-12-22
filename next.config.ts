import type { NextConfig } from "next";

/**
 * Security headers. The CSP is derived from the actual Clerk and Convex
 * endpoints this build talks to (decoded from the publishable key / env), so it
 * can stay tight without hand-maintained hostnames.
 *
 * Enforced in production; report-only in development so local tooling (HMR,
 * React DevTools) never breaks — violations still show in the console.
 */
function clerkFrontendApi(): string[] {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) return ["https://*.clerk.accounts.dev"];
  try {
    const host = Buffer.from(key.split("_")[2] ?? "", "base64").toString("utf8").replace(/\$$/, "");
    return host ? [`https://${host}`] : [];
  } catch {
    return [];
  }
}

function convexOrigins(): string[] {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return [];
  const u = new URL(url);
  const ws = `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`;
  return [u.origin, ws];
}

const isDev = process.env.NODE_ENV !== "production";
const clerk = clerkFrontendApi();
// Clerk's optional bot-protection script (*.protect.clerk.com) isn't allowed here. Sign-in works without it;
// the browser just logs a blocked load. To turn it on, allow that host in script-src, connect-src and frame-src.

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ""} ${clerk.join(" ")} https://challenges.cloudflare.com`,
  `connect-src 'self' ${clerk.join(" ")} ${convexOrigins().join(" ")} https://clerk-telemetry.com`,
  // Listing photos are served from Convex storage; blob: is the local preview before upload.
  `img-src 'self' data: blob: https://img.clerk.com ${convexOrigins()[0] ?? ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
]
  .map((d) => d.replace(/\s+/g, " ").trim())
  .join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Tailwind v4 via its Turbopack loader (no PostCSS config needed).
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: isDev ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ],
      },
    ];
  },
};

export default nextConfig;
