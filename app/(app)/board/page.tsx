"use client";

import { useQuery } from "convex/react";
import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ToolCard } from "@/components/tools/ToolCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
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

  return (
    <>
      <PageHeader eyebrow="Your neighbourhood" title="The board">
        <Link href="/listings?new=1">
          <Button>Lend a tool</Button>
        </Link>
      </PageHeader>

      <div className="mb-8 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <Input
              type="search"
              placeholder="Search tools — drill, ladder, tent…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
              aria-label="Search tools"
              maxLength={60}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="size-4 accent-[var(--color-shop)]" />
            Available now
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
          <CategoryChip active={!category} onClick={() => setCategory(undefined)}>All</CategoryChip>
          {CATEGORIES.map((c) => (
            <CategoryChip key={c} active={category === c} onClick={() => setCategory(c)}>
              {CATEGORY_LABELS[c]}
            </CategoryChip>
          ))}
        </div>
      </div>

      {visible === undefined ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-64" />)}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={term || category ? "Nothing matches that" : "The board is empty"}
          body={term || category ? "Try another category or search term — or lend one yourself." : "Be the first on your street to lend something."}
          action={<Link href="/listings?new=1"><Button>Lend a tool</Button></Link>}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tool) => <ToolCard key={tool._id} tool={tool} />)}
        </div>
      )}
    </>
  );
}

function CategoryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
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
