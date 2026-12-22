import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Only the pages anyone can read. Everything else is behind sign-in. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/guidelines", "/privacy"].map((path) => ({ url: new URL(path, SITE_URL).href }));
}
