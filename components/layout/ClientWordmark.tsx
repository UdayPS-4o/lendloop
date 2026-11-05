"use client";

import { useCommunity } from "@/lib/community";
import { Wordmark } from "./Wordmark";

/** The sign, with the community's own name (it lives in Convex). */
export function ClientWordmark({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  const community = useCommunity();
  return <Wordmark href={href} name={community?.name} compact={compact} />;
}
