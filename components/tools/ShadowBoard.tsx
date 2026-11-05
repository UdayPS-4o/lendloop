import { CATEGORY_LABELS, type Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./CategoryIcon";

/**
 * The public board: tools that are in hang as manila tags; tools that are out
 * leave only their painted outline — which is also how the public page says
 * "on loan" without saying who has what.
 */
const TILTS = ["-rotate-3", "rotate-2", "-rotate-1", "rotate-3", "rotate-1", "-rotate-2"];

export function HangingTag({ name, category, index = 0 }: { name: string; category: Category; index?: number }) {
  return (
    <div className={cn("relative pt-4", TILTS[index % TILTS.length])}>
      <Hook />
      <div className="swing">
        <div className="tag-wrap">
          <div className="tag w-[136px] sm:w-[150px]">
            <div className="tag-body flex min-h-[150px] flex-col px-3 pb-3 pt-9">
              <span className="grid size-10 place-items-center border-2 border-ink bg-tag">
                <CategoryIcon category={category} size={22} strokeWidth={2} className="text-ink" />
              </span>
              <span className="mt-2.5 line-clamp-3 font-display text-[17px] font-extrabold uppercase leading-[1.02] text-ink">{name}</span>
              <span className="stamp mt-auto pt-2 text-[9.5px] text-ink-faint">{CATEGORY_LABELS[category]}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShadowTag({ index = 0 }: { index?: number }) {
  return (
    <div className={cn("relative pt-4", TILTS[(index + 3) % TILTS.length])} aria-hidden>
      <Hook muted />
      <div className="tag-shadow flex min-h-[150px] w-[136px] flex-col items-center justify-center sm:w-[150px]">
        <span className="stamp border-2 border-ink bg-board px-1.5 py-0.5 text-[10px] text-ink">Out on loan</span>
      </div>
    </div>
  );
}

/** A pegboard hook: the bit of bent wire the tag hangs from. */
function Hook({ muted }: { muted?: boolean }) {
  return (
    <svg viewBox="0 0 20 30" className="absolute left-1/2 top-0 z-10 h-[30px] w-5 -translate-x-1/2" aria-hidden>
      <circle cx="10" cy="5" r="4" fill="var(--color-hole)" />
      <path d="M10 5v12a4 4 0 0 0 8 0" fill="none" stroke={muted ? "var(--color-hole)" : "#2b2b2b"} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
