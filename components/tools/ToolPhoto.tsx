import type { Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./CategoryIcon";

/**
 * A listing's photo, or, when there isn't one, the category's pictogram on a
 * quiet plate.
 */
export function ToolPhoto({ url, category, name, className, iconSize = 44 }: { url: string | null; category: Category; name: string; className?: string; iconSize?: number }) {
  return (
    <div className={cn("relative overflow-hidden rounded-xl", url ? "bg-manila" : "plate", className)}>
      {url ? (
        // Convex storage URLs are signed and already sized client-side; no optimiser needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <CategoryIcon category={category} size={iconSize} strokeWidth={1.3} className="text-ink-soft" />
        </div>
      )}
    </div>
  );
}
