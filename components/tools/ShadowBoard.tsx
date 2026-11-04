import { CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./CategoryIcon";

/**
 * The signature element: a workshop shadow board. Tools that are in hang as
 * tags on pegs; tools that are out leave only their dashed outline — which is
 * also how the public page shows "on loan" without saying who has what.
 */
const TILTS = ["-rotate-2", "rotate-1", "-rotate-1", "rotate-2", "rotate-0", "-rotate-[1.5deg]"];

export function HangingTag({ name, category, index = 0, compact = false }: { name: string; category: Category; index?: number; compact?: boolean }) {
  return (
    <div className={cn("relative pt-3", TILTS[index % TILTS.length])}>
      <Peg />
      <div className="swing">
        <div className={cn("tag", compact ? "w-[132px]" : "w-[150px]")}>
          <div className="tag-body flex flex-col px-3 pb-3 pt-7">
            <CategoryIcon category={category} size={20} strokeWidth={1.75} className="mb-2 text-shop" />
            <span className="line-clamp-2 text-[13px] font-semibold leading-tight text-ink">{name}</span>
            <span className="stamp mt-2 text-[10px] text-ink-faint">{CATEGORY_LABELS[category]}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShadowTag({ index = 0, compact = false }: { index?: number; compact?: boolean }) {
  return (
    <div className={cn("relative pt-3", TILTS[(index + 3) % TILTS.length])} aria-hidden>
      <Peg muted />
      <div className={cn("tag-shadow flex h-[118px] flex-col items-center justify-center", compact ? "w-[132px]" : "w-[150px]")}>
        <span className="stamp rounded border border-hole px-1.5 py-0.5 text-[10px] text-ink-faint">Out on loan</span>
      </div>
    </div>
  );
}

function Peg({ muted }: { muted?: boolean }) {
  return (
    <span
      className={cn(
        "absolute left-1/2 top-[13px] z-10 size-[7px] -translate-x-1/2 rounded-full",
        muted ? "bg-hole" : "bg-ink-soft shadow-[0_1px_0_rgba(255,255,255,0.6)]",
      )}
      aria-hidden
    />
  );
}
