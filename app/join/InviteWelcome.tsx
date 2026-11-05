"use client";

import { useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { HouseRules, JoinCta } from "@/app/landing";
import { useCommunity, invite } from "@/lib/community";

/**
 * Landing spot for an invite link. The code is kept in this browser so it
 * survives the sign-up round trip; the join screen redeems it (and falls back
 * to a normal request if an admin has since replaced the link).
 */
export function InviteWelcome({ code }: { code: string | null }) {
  const community = useCommunity();
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();

  useEffect(() => {
    if (code) invite.save(code);
  }, [code]);
  useEffect(() => {
    if (code && isAuthenticated) router.replace("/board");
  }, [code, isAuthenticated, router]);

  const name = community?.name ?? "the tool library";
  return (
    <div className="pegboard flex-1">
      <div className="mx-auto grid w-full max-w-5xl items-start gap-8 px-4 pb-20 pt-10 sm:px-5 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="stamp mb-3 inline-block bg-ink px-2 py-1 text-tag">{code ? "You've been invited" : "Invite link"}</p>
          <h1 className="font-stencil text-[clamp(2.8rem,7vw,4.6rem)] font-black uppercase leading-[0.88]">{code ? `Join ${name}` : "That link is missing its code"}</h1>
          <p className="mt-5 max-w-md text-[16px] font-semibold leading-[1.8]">
            <span className="on-board">
              {code
                ? "A neighbour sent you this link, so you can skip the waiting list. Sign up, agree to the house rules, and you're in."
                : "Ask whoever sent it for the full link — or request to join from the front page."}
            </span>
          </p>
          <div className="mt-7">
            <JoinCta invited={!!code} />
          </div>
        </div>
        <div className="sheet p-6">
          <h2 className="font-display text-2xl font-extrabold uppercase">House rules</h2>
          <p className="mb-4 text-[13px] text-ink-soft">You&apos;ll be asked to agree to these.</p>
          <HouseRules />
        </div>
      </div>
    </div>
  );
}
