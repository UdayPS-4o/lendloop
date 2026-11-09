"use client";

import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowRight, CalendarDays, Check } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Guidelines } from "@/components/membership/MembershipGate";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { buttonClass } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { useCommunity } from "@/lib/community";
import { cn } from "@/lib/utils";

/**
 * Primary call to action. Signed-out visitors get the Clerk sign-in modal
 * (new people can switch to sign-up inside it); an invite link goes straight
 * to sign-up.
 */
export function JoinCta({ size = "lg", tone = "primary", invited = false }: { size?: "md" | "lg"; tone?: "primary" | "dark" | "light"; invited?: boolean }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const className =
    tone === "light" ? cn(buttonClass("secondary", size), "border-transparent bg-white hover:border-transparent hover:bg-manila") : buttonClass(tone === "dark" ? "dark" : "primary", size);
  if (isLoading) return <Skeleton className={size === "lg" ? "h-[50px] w-64" : "h-11 w-56"} />;
  if (isAuthenticated) {
    return (
      <Link href="/board" className={cn(className, "no-underline")}>
        Open the board <ArrowRight size={18} strokeWidth={2} />
      </Link>
    );
  }
  if (invited) {
    return (
      <SignUpButton mode="modal" forceRedirectUrl="/board" signInForceRedirectUrl="/board">
        <button className={className}>
          Accept the invite <ArrowRight size={18} strokeWidth={2} />
        </button>
      </SignUpButton>
    );
  }
  return (
    <SignInButton mode="modal" forceRedirectUrl="/board" signUpForceRedirectUrl="/board">
      <button className={className}>Sign in to lend or borrow</button>
    </SignInButton>
  );
}

export function SignInLink() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isLoading || isAuthenticated) return null;
  return (
    <SignInButton mode="modal" forceRedirectUrl="/board" signUpForceRedirectUrl="/board">
      <button className="inline-flex h-11 items-center whitespace-nowrap rounded-[10px] px-[18px] text-[15px] font-medium text-ink hover:bg-manila max-sm:hidden">Sign in</button>
    </SignInButton>
  );
}

export function CommunityName({ fallback = "LendLoop" }: { fallback?: string }) {
  const community = useCommunity();
  return <>{community?.name ?? fallback}</>;
}

export function Tagline() {
  const community = useCommunity();
  return <>{community?.tagline ?? "Borrow what you need. Lend what you don't."}</>;
}

/** Hero headline: the tagline, split at the full stop so the second half can be quieter. */
export function HeroHeadline() {
  const community = useCommunity();
  const text = community?.tagline?.trim() || "Borrow what you need. Lend what you don't.";
  const cut = text.indexOf(". ");
  const first = cut > 0 ? text.slice(0, cut + 1) : text;
  const rest = cut > 0 ? text.slice(cut + 2) : "";
  return (
    <>
      {first}
      {rest && (
        <>
          <br />
          <span className="text-[#8a8d93]">{rest}</span>
        </>
      )}
    </>
  );
}

export function LiveCounts() {
  const data = useQuery(api.tools.listPublic);
  if (!data) return <Skeleton className="h-6 w-56 rounded-full" />;
  return (
    <span className="inline-flex h-6 items-center gap-1.5 self-start rounded-full bg-manila px-2.5 text-xs font-medium text-ink-faint">
      <span className="size-1.5 rounded-full bg-accent" />
      {data.tools.length} tools in · {data.onLoanCount} out on loan
    </span>
  );
}

/** A picture of what a request looks like. Illustration only: no live data. */
export function HeroPreview() {
  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col gap-3.5 rounded-3xl bg-[#f6f6f4] p-7" aria-hidden>
      <div className="flex flex-col gap-3.5 rounded-[14px] border border-line bg-white p-4 shadow-[var(--shadow-hard)]">
        <div className="grid h-[180px] place-items-center rounded-[10px] bg-[#eeeeeb]">
          <CategoryIcon category="ladders" size={64} strokeWidth={1.2} className="text-ink-soft" />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-semibold">Extension ladder (6 m)</div>
            <div className="text-sm text-ink-faint">Ladders · Good condition</div>
          </div>
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-moss px-2.5 text-xs font-medium text-shop-deep">
            <span className="size-1.5 rounded-full bg-current" />
            Available
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-line px-3 py-2.5 text-sm">
          <span className="inline-flex items-center gap-2">
            <CalendarDays size={16} strokeWidth={1.8} />
            Thu 12 – Sat 14 Nov
          </span>
          <span className="text-ink-faint">3 days</span>
        </div>
        <span className="inline-flex h-11 items-center justify-center rounded-[10px] bg-ink font-medium text-white">Request to borrow</span>
      </div>
      <div className="mx-3 flex items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3 shadow-[var(--shadow-hard)]">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-moss text-accent">
          <Check size={16} strokeWidth={2.4} />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium">Your request was approved</div>
          <div className="text-[13px] text-ink-faint">Pickup details are now visible · just now</div>
        </div>
      </div>
    </div>
  );
}

export function PublicCatalogue() {
  const data = useQuery(api.tools.listPublic);
  const [category, setCategory] = useState<Category | null>(null);
  const counts = useMemo(() => {
    const c = new Map<Category, number>();
    for (const t of data?.tools ?? []) c.set(t.category, (c.get(t.category) ?? 0) + 1);
    return c;
  }, [data]);
  const visible = (data?.tools ?? []).filter((t) => !category || t.category === category);

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="text-[32px] font-semibold leading-tight tracking-[-0.03em]">Available right now</h2>
          <p className="max-w-[560px] text-ink-faint">
            {data ? `${data.tools.length} tools you could borrow this week.` : "Loading the shelf…"} Sign in to see who&apos;s lending and to pick your dates.
          </p>
        </div>
        {data && data.onLoanCount > 0 && <span className="text-sm text-ink-faint">{data.onLoanCount} more are out on loan</span>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <Chip active={!category} onClick={() => setCategory(null)}>
          All <span className="opacity-60">{data?.tools.length ?? 0}</span>
        </Chip>
        {CATEGORIES.filter((c) => counts.has(c)).map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(category === c ? null : c)}>
            {CATEGORY_LABELS[c]} <span className="opacity-60">{counts.get(c)}</span>
          </Chip>
        ))}
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-7">
        {data === undefined && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/3]" />)}
        {visible.map((t, i) => (
          <li key={`${t.name}-${i}`} className="flex flex-col gap-2.5">
            <div className="plate grid aspect-[4/3] place-items-center rounded-xl">
              <CategoryIcon category={t.category} size={44} strokeWidth={1.3} className="text-ink-soft" />
            </div>
            <div>
              <div className="font-medium">{t.name}</div>
              <div className="text-sm text-ink-faint">{CATEGORY_LABELS[t.category]}</div>
            </div>
          </li>
        ))}
      </ul>
      {data && visible.length === 0 && <p className="rounded-2xl border border-dashed border-hole px-6 py-12 text-center text-ink-faint">Nothing here yet. Join and be the first to lend one.</p>}
    </div>
  );
}

export function HouseRules() {
  const community = useCommunity();
  if (!community) return <Skeleton className="h-48" />;
  return <Guidelines text={community.guidelines} />;
}

export function ContactLink({ className }: { className?: string }) {
  const community = useCommunity();
  if (!community?.contactEmail) return null;
  return (
    <a href={`mailto:${community.contactEmail}`} className={className}>
      Contact an organiser
    </a>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium",
        active ? "border-ink bg-ink text-white" : "border-[#e4e4e1] bg-white text-ink-soft hover:border-[#a1a1aa]",
      )}
    >
      {children}
    </button>
  );
}
