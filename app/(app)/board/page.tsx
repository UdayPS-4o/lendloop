"use client";

import { useQuery } from "convex/react";
import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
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
      <PageHeader eyebrow={tools ? `${tools.length - out} in · ${out} out` : "The board"} title="What's on the board">
        <Link href="/listings?new=1" className={buttonClass("primary", "lg")}>
          <Plus size={18} strokeWidth={3} /> Lend a tool
        </Link>
      </PageHeader>

      <div className="mb-10 border-[2.5px] border-ink bg-ink shadow-[var(--shadow-hard)]">
        <div className="flex flex-wrap items-center gap-3 p-3">
          <div className="relative min-w-0 flex-1 basis-64">
            <Search size={18} strokeWidth={2.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink" />
            <input
              type="search"
              placeholder="Drill, ladder, tent…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full border-2 border-ink bg-panel pl-10 pr-3 text-[15px] font-medium text-ink placeholder:text-ink-faint focus:outline-none focus:shadow-[0_0_0_4px_var(--color-tag)]"
              aria-label="Search tools"
              maxLength={60}
            />
          </div>
          <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[13px] font-bold uppercase tracking-[0.05em] text-manila">
            <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="size-5 accent-[var(--color-tag)]" />
            Available now
          </label>
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-t-2 border-ink bg-board-deep px-3 py-2.5" role="group" aria-label="Filter by category">
          <Drawer active={!category} onClick={() => setCategory(undefined)}>
            All
          </Drawer>
          {CATEGORIES.map((c) => (
            <Drawer key={c} active={category === c} onClick={() => setCategory(category === c ? undefined : c)}>
              <CategoryIcon category={c} size={15} strokeWidth={2.25} />
              {CATEGORY_LABELS[c]}
            </Drawer>
          ))}
        </div>
      </div>

      {visible === undefined ? (
        <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[380px]" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={term || category || onlyAvailable ? "Nothing matches that" : "The board is empty"}
          body={term || category || onlyAvailable ? "Try another drawer or search — or be the one who lends it." : "Be the first on your street to hang something up."}
          action={
            <Link href="/listings?new=1" className={buttonClass("primary")}>
              Lend a tool
            </Link>
          }
        />
      ) : (
        <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tool, i) => (
            <ToolCard key={tool._id} tool={tool} index={i} />
          ))}
        </div>
      )}
    </>
  );
}

/** Category filter as parts-drawer labels. */
function Drawer({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 border-2 border-ink px-2.5 py-1 text-[12.5px] font-bold uppercase tracking-[0.04em] transition-colors",
        active ? "bg-tag text-ink shadow-[inset_0_-3px_0_0_var(--color-ink)]" : "bg-manila text-ink hover:bg-panel",
      )}
    >
      {children}
    </button>
  );
}
