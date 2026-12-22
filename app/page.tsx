import { Check, FileText, Lock, ShieldCheck, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import { PublicShell } from "@/components/layout/PublicShell";
import { DESCRIPTION, publicPage, SITE_URL } from "@/lib/site";
import { CommunityName, HeroHeadline, HeroPreview, HouseRules, JoinCta, LiveCounts, PublicCatalogue } from "./landing";

export const metadata: Metadata = publicPage("/");

/** For search engines: what this is and that it costs nothing. */
const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "LendLoop",
  url: SITE_URL.href,
  description: DESCRIPTION,
  image: new URL("/og.png", SITE_URL).href,
  applicationCategory: "LifestyleApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

const STEPS = [
  ["List what you own", "Add a photo, the condition and a line of description. Takes about a minute."],
  ["Ask for dates", "Pick the days you need. Booked days are blocked, so two people can't ask for the same dates."],
  ["Owner approves", "You get an email the moment they answer. Pickup details only show up after a yes."],
  ["Bring it back", "If a return runs late, a friendly reminder goes out once a day. Nobody has to chase anyone."],
] as const;

const TRUST = [
  { icon: UserCheck, title: "You choose who joins", body: "Organisers can require approval for new members, or open the door to anyone with a link." },
  { icon: Lock, title: "Your address stays private", body: "Only the neighbour you approve sees your pickup details. Emails are never shown." },
  { icon: ShieldCheck, title: "Trusted Lender badges", body: "Organisers mark lenders with a good track record, so you know who to ask first." },
  { icon: FileText, title: "A clear record of every loan", body: "Every request, answer and reminder is timestamped on the loan, so you can always see what happened." },
] as const;

const SEES = [
  ["Anyone", "Tool names and categories, and how many are out. Nothing about who owns them."],
  ["Members", "First name and last initial, rough area, listings and condition. Never your email or phone."],
  ["The two of you", "Pickup details and your loan's chat. Not even admins can read it."],
  ["Emails", "Say what changed and link back here. They never copy messages, notes or addresses."],
] as const;

export default function Home() {
  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <section className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-14 px-6 pb-[72px] pt-14 sm:pt-[88px]">
        <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-6">
          <span className="inline-flex h-6 items-center gap-1.5 self-start rounded-full bg-manila px-2.5 text-xs font-medium text-ink-faint">
            <span className="size-1.5 rounded-full bg-accent" />
            <CommunityName fallback="A neighbourhood tool library" />
          </span>
          <h1 className="text-[clamp(2.5rem,6vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
            <HeroHeadline />
          </h1>
          <p className="max-w-[500px] text-[19px] leading-[1.55] text-ink-faint">
            The ladder in one garage and the pressure washer in another, shared by the whole street. No fees, no deposits. Pick your dates, the owner says yes, and you collect it.
          </p>
          <div className="flex flex-wrap gap-3">
            <JoinCta />
            <a
              href="#shelf"
              className="inline-flex h-[50px] items-center justify-center rounded-[10px] border border-[#e4e4e1] bg-white px-[22px] text-base font-medium text-ink no-underline hover:border-[#a1a1aa]"
            >
              Browse tools
            </a>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-faint">
            {["Free, always", "One neighbourhood", "Addresses stay private"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <Check size={16} strokeWidth={2} className="text-accent" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <LiveCounts />
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <HeroPreview />
        </div>
      </section>

      <section id="shelf" className="border-t border-[#efefec]">
        <div className="mx-auto w-full max-w-[1200px] px-6 py-[72px]">
          <PublicCatalogue />
        </div>
      </section>

      <section id="how" className="border-y border-[#efefec] bg-[#fafaf9]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-9 px-6 py-[72px]">
          <h2 className="text-[32px] font-semibold tracking-[-0.03em]">How it works</h2>
          <ol className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-white p-6">
                <span className="text-[13px] font-medium text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="text-ink-faint">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="trust">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap gap-12 px-6 py-[72px]">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
            <h2 className="text-[32px] font-semibold leading-tight tracking-[-0.03em]">Built for people who live next door</h2>
            <p className="text-[17px] text-ink-faint">We only ask for what&apos;s needed to make a loan happen, and we show only what&apos;s needed to see it through.</p>
          </div>
          <ul className="grid min-w-0 flex-[2_1_560px] grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-10 gap-y-8">
            {TRUST.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3.5">
                <Icon size={22} strokeWidth={1.8} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <div>
                  <div className="font-semibold">{title}</div>
                  <div className="text-sm text-ink-faint">{body}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-[#efefec] bg-[#fafaf9]">
        <div className="mx-auto grid w-full max-w-[1200px] gap-12 px-6 py-[72px] lg:grid-cols-2">
          <div>
            <h2 className="text-[32px] font-semibold tracking-[-0.03em]">House rules</h2>
            <p className="mt-2 text-ink-faint">Everyone agrees to these when they join.</p>
            <div className="sheet mt-6 p-5">
              <HouseRules />
            </div>
          </div>
          <div>
            <h2 className="text-[32px] font-semibold tracking-[-0.03em]">Who sees what</h2>
            <dl className="mt-6 space-y-5 leading-relaxed">
              {SEES.map(([who, what]) => (
                <div key={who} className="grid grid-cols-[8.5rem_1fr] gap-4 border-t border-line pt-4">
                  <dt className="font-medium">{who}</dt>
                  <dd className="text-ink-faint">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1200px] px-6 py-[72px]">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-ink px-10 py-14 text-white">
          <div className="flex max-w-[560px] flex-col gap-2">
            <h2 className="text-[32px] font-semibold leading-tight tracking-[-0.03em]">That drill you used once is still in the garage.</h2>
            <p className="text-[17px] text-[#c9cacd]">Lend it to someone a few doors down.</p>
          </div>
          <JoinCta tone="light" />
        </div>
      </section>
    </PublicShell>
  );
}
