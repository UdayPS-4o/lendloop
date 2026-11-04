"use client";

import { SignInButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { HangingTag, ShadowTag } from "@/components/tools/ShadowBoard";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";

export function SignInCta({ compact }: { compact?: boolean }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  if (isLoading) return <Skeleton className={compact ? "h-8 w-28" : "h-10 w-52"} />;
  if (isAuthenticated) {
    return (
      <Link href="/board">
        <Button size={compact ? "sm" : "md"}>
          Open the board <ArrowRight size={16} />
        </Button>
      </Link>
    );
  }
  return (
    <SignInButton mode="modal" forceRedirectUrl="/board">
      <Button size={compact ? "sm" : "md"} variant={compact ? "secondary" : "primary"}>
        Sign in to lend or borrow
      </Button>
    </SignInButton>
  );
}

export function HeroBoard() {
  const data = useQuery(api.tools.listPublic);
  const tools = data?.tools.slice(0, 7) ?? [];
  const shadows = Math.min(data?.onLoanCount ?? 0, 2);
  return (
    <figure className="pegboard relative rounded-[22px] border border-line p-6 shadow-[inset_0_2px_0_rgba(255,255,255,0.7)] sm:p-8">
      <div className="grid grid-cols-2 justify-items-center gap-x-4 gap-y-6 sm:grid-cols-3">
        {data === undefined
          ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mt-3 h-[118px] w-[132px]" />)
          : [
              ...tools.map((t, i) => <HangingTag key={`t${i}`} name={t.name} category={t.category} index={i} compact />),
              ...Array.from({ length: shadows }, (_, i) => <ShadowTag key={`s${i}`} index={i} compact />),
            ].slice(0, 9)}
      </div>
      <figcaption className="mt-6 flex items-center gap-2 text-xs text-ink-soft">
        <span className="inline-block h-3 w-4 rounded-sm border border-dashed border-ink-faint" aria-hidden />
        {data && data.onLoanCount > 0
          ? `Dashed outlines are tools out on loan right now (${data.onLoanCount}).`
          : "Live from the board. Dashed outlines appear when a tool is out on loan."}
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
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-extrabold tracking-wide">Available right now</h2>
          <p className="mt-1 text-sm text-ink-soft">
            {data ? `${data.tools.length} tools ready to borrow` : "Loading the board…"}
            {data && data.onLoanCount > 0 ? ` · ${data.onLoanCount} out on loan` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
          <Chip active={!category} onClick={() => setCategory(null)}>All</Chip>
          {CATEGORIES.filter((c) => counts.has(c)).map((c) => (
            <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
              {CATEGORY_LABELS[c]} <span className="opacity-55">{counts.get(c)}</span>
            </Chip>
          ))}
        </div>
      </div>

      <ul className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {data === undefined &&
          Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="bg-panel p-4">
              <Skeleton className="h-5 w-2/3" />
            </li>
          ))}
        {visible.map((t, i) => (
          <li key={`${t.name}-${i}`} className="flex items-center gap-3 bg-panel px-4 py-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-moss text-shop">
              <CategoryIcon category={t.category} size={18} strokeWidth={1.75} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{t.name}</span>
              <span className="stamp text-[10px] text-ink-faint">{CATEGORY_LABELS[t.category]}</span>
            </span>
          </li>
        ))}
        {data && visible.length === 0 && (
          <li className="bg-panel px-4 py-8 text-center text-sm text-ink-soft sm:col-span-2 lg:col-span-3">
            Nothing in this category yet — sign in and be the first to lend one.
          </li>
        )}
      </ul>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
        active ? "border-ink bg-ink text-panel" : "border-line bg-panel text-ink-soft hover:border-ink-faint hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
