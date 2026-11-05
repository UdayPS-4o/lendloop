import type { FunctionReturnType } from "convex/server";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import type { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";
import { AvailabilityLine, OutStamp } from "./Availability";
import { ToolPhoto } from "./ToolPhoto";

type Tool = FunctionReturnType<typeof api.tools.browse>[number];

const TILTS = ["rotate-[-1.2deg]", "rotate-[0.8deg]", "rotate-0", "rotate-[1.4deg]", "rotate-[-0.6deg]", "rotate-[0.4deg]"];

/** A manila tag hanging on the board. */
export function ToolCard({ tool, index = 0 }: { tool: Tool; index?: number }) {
  const out = tool.availability.status === "on_loan";
  return (
    <Link href={`/tools/${tool._id}`} className={cn("group block focus-visible:outline-offset-8", TILTS[index % TILTS.length])}>
      <div className="swing">
        <article className="tag-wrap">
          <div className="tag" style={out ? ({ "--tag-fill": "#e9d7ab" } as React.CSSProperties) : undefined}>
            <div className="tag-body flex h-full flex-col px-4 pb-4 pt-9">
              <div className="relative">
                <ToolPhoto url={tool.photoUrl} category={tool.category} name={tool.name} className={cn("aspect-[16/10]", out && "opacity-75 grayscale-[0.4]")} />
                <OutStamp availability={tool.availability} />
                <span className="absolute left-2 top-2">
                  {tool.isMine ? <Badge tone="ink">Yours</Badge> : <Badge className="bg-panel/95 text-ink">{CONDITION_LABELS[tool.condition]}</Badge>}
                </span>
              </div>
              <p className="stamp mt-3 text-[10px] text-ink-faint">{CATEGORY_LABELS[tool.category]}</p>
              <h3 className="mt-0.5 font-display text-[23px] font-extrabold uppercase leading-[1.02] tracking-[0.01em] text-ink group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
                {tool.name}
              </h3>
              <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-snug text-ink-soft">{tool.description}</p>
              <div className="mt-auto pt-3">
                <AvailabilityLine availability={tool.availability} isMine={tool.isMine} />
                <div className="mt-3 flex items-center justify-between gap-2 border-t-2 border-dashed border-ink/30 pt-2.5 text-[13px]">
                  <span className="inline-flex min-w-0 items-center gap-1 font-bold">
                    <span className="truncate">{tool.isMine ? "You" : tool.lender.name}</span>
                    {tool.lender.trusted && <ShieldCheck size={14} className="shrink-0 text-shop" aria-label="Trusted lender" />}
                  </span>
                  {tool.lender.area && <span className="truncate text-xs text-ink-faint">{tool.lender.area}</span>}
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>
    </Link>
  );
}
