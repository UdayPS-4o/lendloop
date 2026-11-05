"use client";

import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Guidelines } from "@/components/membership/MembershipGate";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { HangingTag, ShadowTag } from "@/components/tools/ShadowBoard";
import { buttonClass } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { useCommunity } from "@/lib/community";
import { cn } from "@/lib/utils";

/** Primary call to action: what a visitor can actually do here. */
export function JoinCta({ size = "lg", tone = "primary", invited = false }: { size?: "md" | "lg"; tone?: "primary" | "dark"; invited?: boolean }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const community = useCommunity();
  if (isLoading) return <Skeleton className={size === "lg" ? "h-12 w-56" : "h-10 w-40"} />;
  if (isAuthenticated) {
    return (
      <Link href="/board" className={buttonClass(tone, size)}>
        Open the board <ArrowRight size={18} strokeWidth={2.5} />
      </Link>
    );
  }
  return (
    <SignUpButton mode="modal" forceRedirectUrl="/board" signInForceRedirectUrl="/board">
      <button className={buttonClass(tone, size)}>
        {invited ? "Accept the invite" : community?.joinPolicy === "open" ? "Join the library" : "Ask to join"} <ArrowRight size={18} strokeWidth={2.5} />
      </button>
    </SignUpButton>
  );
}

export function SignInLink() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isLoading || isAuthenticated) return null;
  return (
    <SignInButton mode="modal" forceRedirectUrl="/board">
      <button className="whitespace-nowrap text-[13px] font-bold uppercase tracking-[0.06em] text-manila underline-offset-4 hover:text-tag hover:underline">Sign in</button>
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

export function LiveCounts() {
  const data = useQuery(api.tools.listPublic);
  if (!data) return <Skeleton className="h-7 w-64" />;
  return (
    <p className="flex flex-wrap gap-2">
      <span className="stamp border-2 border-ink bg-panel px-2 py-1 text-ink">{data.tools.length} tools in</span>
      <span className="stamp border-2 border-ink bg-tag px-2 py-1 text-ink">{data.onLoanCount} out on loan</span>
    </p>
  );
}

export function HeroBoard() {
  const data = useQuery(api.tools.listPublic);
  const tools = data?.tools.slice(0, 7) ?? [];
  const shadows = Math.min(data?.onLoanCount ?? 0, 2);
  const tags = [
    ...tools.map((t, i) => <HangingTag key={`t${i}`} name={t.name} category={t.category} index={i} />),
    ...Array.from({ length: shadows }, (_, i) => <ShadowTag key={`s${i}`} index={i} />),
  ];
  // Interleave the outlines so they read as gaps on the wall.
  if (shadows > 0 && tags.length > 4) tags.splice(2, 0, tags.pop()!);
  return (
    <figure className="relative">
      <div className="grid grid-cols-2 justify-items-center gap-x-3 gap-y-5 sm:grid-cols-3">
        {data === undefined
          ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mt-4 h-[150px] w-[136px] sm:w-[150px]" />)
          : tags.length === 0
            ? <p className="col-span-full py-16 text-center font-bold">Nothing hanging yet. Be the first to lend something.</p>
            : tags.slice(0, 9)}
      </div>
      <figcaption className="mt-6 flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className="tag-shadow inline-block h-4 w-5 [--tag-cut:5px]" aria-hidden />
        Live from the board. Painted outlines are tools out on loan right now.
      </figcaption>
    </figure>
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
    <div className="sheet">
      <div className="plank flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div>
          <h2 className="font-stencil text-3xl font-black uppercase tracking-[0.03em] text-tag sm:text-4xl">Available right now</h2>
          <p className="mt-1 text-sm text-manila">
            {data ? `${data.tools.length} ready to borrow` : "Loading the board…"}
            {data && data.onLoanCount > 0 ? ` · ${data.onLoanCount} out on loan` : ""} · lenders are shown to members only
          </p>
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto border-b-2 border-ink bg-manila px-4 py-3" role="group" aria-label="Filter by category">
        <Chip active={!category} onClick={() => setCategory(null)}>
          All
        </Chip>
        {CATEGORIES.filter((c) => counts.has(c)).map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(category === c ? null : c)}>
            {CATEGORY_LABELS[c]} <span className="font-mono text-[11px]">{counts.get(c)}</span>
          </Chip>
        ))}
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
        {data === undefined &&
          Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="border-b-2 border-dashed border-ink/20 p-4">
              <Skeleton className="h-5 w-2/3" />
            </li>
          ))}
        {visible.map((t, i) => (
          <li key={`${t.name}-${i}`} className="flex items-center gap-3 border-b-2 border-dashed border-ink/20 px-4 py-3 sm:[&:nth-child(2n)]:border-l-2 lg:[&:nth-child(2n)]:border-l-0 lg:[&:not(:nth-child(3n+1))]:border-l-2">
            <span className="grid size-9 shrink-0 place-items-center border-2 border-ink bg-tag">
              <CategoryIcon category={t.category} size={18} strokeWidth={2.25} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-bold">{t.name}</span>
              <span className="stamp text-[10px] text-ink-faint">{CATEGORY_LABELS[t.category]}</span>
            </span>
          </li>
        ))}
        {data && visible.length === 0 && (
          <li className="px-4 py-10 text-center text-[15px] font-medium sm:col-span-2 lg:col-span-3">Nothing in this drawer yet — join and be the first to lend one.</li>
        )}
      </ul>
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
      Contact the admins
    </a>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 border-2 border-ink px-2.5 py-1 text-[12.5px] font-bold uppercase tracking-[0.04em]",
        active ? "bg-ink text-tag" : "bg-panel text-ink hover:bg-tag",
      )}
    >
      {children}
    </button>
  );
}
