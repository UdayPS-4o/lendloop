import type { Category } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./CategoryIcon";

/**
 * A listing's photo, or — when there isn't one — the category's pictogram
 * stencilled on a plain plate. (Yellow is kept for things you can act on.)
 */
export function ToolPhoto({ url, category, name, className, iconSize = 44 }: { url: string | null; category: Category; name: string; className?: string; iconSize?: number }) {
  return (
    <div className={cn("relative overflow-hidden border-2 border-ink", url ? "bg-ink" : "bg-manila-deep", className)}>
      {url ? (
        // Convex storage URLs are signed and already sized client-side; no optimiser needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <CategoryIcon category={category} size={iconSize} strokeWidth={1.5} className="text-ink/80" />
        </div>
      )}
    </div>
  );
}
