import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * The front page, rules and privacy notice are public; everything behind sign-in is not for crawlers.
 * /join is left open on purpose: it says noindex itself, and chat apps need to read it to preview an invite.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/guidelines", "/privacy"], disallow: ["/board", "/tools", "/listings", "/requests", "/incoming", "/loans", "/admin", "/settings", "/neighbours"] },
    sitemap: new URL("/sitemap.xml", SITE_URL).href,
  };
}
