import type { FunctionReturnType } from "convex/server";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import type { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/lib/domain";
import { AvailabilityLine } from "./Availability";
import { CategoryIcon } from "./CategoryIcon";

type Tool = FunctionReturnType<typeof api.tools.browse>[number];

export function ToolCard({ tool }: { tool: Tool }) {
  const out = tool.availability.status === "on_loan";
  return (
    <Link href={`/tools/${tool._id}`} className="swing block rounded-[10px] focus-visible:outline-offset-4">
      <article className="tag h-full" style={out ? ({ "--tag-fill": "#f1f3ee" } as React.CSSProperties) : undefined}>
        <div className="tag-body flex flex-col px-4 pb-4 pt-8">
          <div className="flex items-start justify-between gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-moss text-shop">
              <CategoryIcon category={tool.category} size={20} strokeWidth={1.75} />
            </span>
            {tool.isMine ? <Badge tone="ink">Yours</Badge> : <Badge>{CONDITION_LABELS[tool.condition]}</Badge>}
          </div>
          <h3 className="mt-3 text-[15px] font-semibold leading-snug text-ink">{tool.name}</h3>
          <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-soft">{tool.description}</p>
          <div className="mt-auto pt-4">
            <AvailabilityLine availability={tool.availability} isMine={tool.isMine} />
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-faint">
              <span className="stamp text-[10px]">{CATEGORY_LABELS[tool.category]}</span>
              <span className="inline-flex items-center gap-1">
                {tool.isMine ? "You" : tool.lender.name}
                {tool.lender.trusted && <ShieldCheck size={13} className="text-shop" aria-label="Trusted lender" />}
              </span>
            </div>
          </div>
        </div>
      </article>
    </Link>
  );
}
