import type { MetadataRoute } from "next";

/** The front page, rules and privacy notice are public; everything behind sign-in is not for crawlers. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/guidelines", "/privacy"], disallow: ["/board", "/tools", "/listings", "/requests", "/incoming", "/loans", "/admin", "/settings", "/neighbours", "/join"] },
  };
}
