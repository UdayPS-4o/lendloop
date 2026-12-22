import type { Metadata } from "next";

/** Where this copy lives, for canonical links, share cards and the sitemap. Other addresses that serve it point here too. */
export const SITE_URL = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://lendloop.udayps.com");

export const DESCRIPTION =
  "A free tool library for one neighbourhood. List the tools you're happy to lend, borrow the ones you need, and get a friendly reminder when it's time to bring them back.";

const openGraph = {
  type: "website",
  siteName: "LendLoop",
  locale: "en_GB",
  images: [{ url: "/og.png", width: 1200, height: 630, alt: "LendLoop. Borrow what you need. Lend what you don't." }],
} satisfies Metadata["openGraph"];

/** Share cards for every page. Titles and descriptions follow the page's own. */
export const shareCard: Metadata = { openGraph, twitter: { card: "summary_large_image" } };

/** For the pages anyone can read: which address search engines should keep. */
export function publicPage(path: string): Metadata {
  return { alternates: { canonical: path }, openGraph: { ...openGraph, url: path } };
}
