"use client";

import { useQuery } from "convex/react";
import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ToolCard } from "@/components/tools/ToolCard";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";

export default function BoardPage() {
  const [category, setCategory] = useState<Category | undefined>();
  const [search, setSearch] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const term = useDeferredValue(search.trim());
  const tools = useQuery(api.tools.browse, { category, search: term || undefined });
  const visible = tools?.filter((t) => !onlyAvailable || t.availability.status === "available");
  const out = tools?.filter((t) => t.availability.status === "on_loan").length ?? 0;

  return (
    <>
      <PageHeader title="Browse" eyebrow={tools ? `${tools.length} tools · ${tools.length - out} available today` : undefined} className="mb-6">
        <Link href="/listings?new=1" className={cn(buttonClass("primary", "sm"), "no-underline")}>
          <Plus size={16} strokeWidth={2} /> List a tool
        </Link>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label className="relative block min-w-0 flex-[1_1_360px]">
          <span className="sr-only">Search tools</span>
          <Search size={18} strokeWidth={2} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            placeholder="Search for a drill, ladder, tent…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 w-full rounded-[10px] border border-[#e4e4e1] bg-white pl-[42px] pr-3 text-[15px] placeholder:text-ink-faint/70 focus:border-accent focus:outline-2 focus:outline-offset-1 focus:outline-accent"
            maxLength={60}
          />
        </label>
        <label className="inline-flex h-11 cursor-pointer select-none items-center gap-2.5 rounded-[10px] border border-[#e4e4e1] px-3.5 text-sm font-medium">
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Available now
        </label>
      </div>

      <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <Chip active={!category} onClick={() => setCategory(undefined)}>
          All
        </Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(category === c ? undefined : c)}>
            {CATEGORY_LABELS[c]}
          </Chip>
        ))}
      </div>

      {visible === undefined ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-8">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3]" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={term || category || onlyAvailable ? "Nothing matches that yet" : "No tools yet"}
          body={term || category || onlyAvailable ? "Try another category, or list one yourself so the next person finds it." : "Be the first on your street to list something."}
          action={
            <Link href="/listings?new=1" className={cn(buttonClass("secondary"), "no-underline")}>
              List a tool
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-8">
          {visible.map((tool) => (
            <ToolCard key={tool._id} tool={tool} />
          ))}
        </div>
      )}
    </>
  );
}

/** Category filter chip. */
function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors",
        active ? "border-ink bg-ink text-white" : "border-[#e4e4e1] bg-white text-ink-soft hover:border-[#a1a1aa]",
      )}
    >
      {children}
    </button>
  );
}
