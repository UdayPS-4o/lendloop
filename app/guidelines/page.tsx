import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, HouseRules, JoinCta } from "@/app/landing";
import { ProsePage, PublicShell } from "@/components/layout/PublicShell";
import { publicPage } from "@/lib/site";

export const metadata: Metadata = {
  title: "House rules",
  description: "What everyone agrees to when they join LendLoop, and what to do if a loan goes wrong.",
  ...publicPage("/guidelines"),
};

export default function GuidelinesPage() {
  return (
    <PublicShell>
      <ProsePage eyebrow="Everyone agrees to these when they join" title="House rules">
        <HouseRules />
        <div className="mt-8 border-t border-line pt-6 text-[15px] leading-relaxed">
          <h2 className=" text-2xl font-semibold">If something goes wrong</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>Talk to the other person first, in the loan&apos;s chat. Most late returns are a forgotten diary entry.</li>
            <li>
              Use <b>Report</b> on a listing or a neighbour&apos;s page if it&apos;s more than that. Reports go to the admins only; the other person never sees who sent one.
            </li>
            <li>Admins can take a listing down or suspend a member, always with a reason that&apos;s recorded and shown to them. Suspensions can be lifted.</li>
          </ul>
          <p className="mt-5 text-[13px] text-ink-soft">
            The library is neighbours lending to neighbours: nobody insures the tools and nobody charges for them. Read <Link href="/privacy" className="font-semibold underline">how your data is handled</Link>
            . <ContactLink className="font-semibold underline" />
          </p>
          <div className="mt-6">
            <JoinCta />
          </div>
        </div>
      </ProsePage>
    </PublicShell>
  );
}
