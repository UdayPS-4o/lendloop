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

/** A listing: photo, name, then who has it. Quiet until you hover. */
export function ToolCard({ tool }: { tool: Tool; index?: number }) {
  const out = tool.availability.status === "on_loan";
  return (
    <Link href={`/tools/${tool._id}`} className="group flex flex-col gap-2.5 rounded-[14px] text-ink no-underline">
      <div className="relative">
        <ToolPhoto url={tool.photoUrl} category={tool.category} name={tool.name} className={cn("aspect-[4/3] rounded-xl transition-colors group-hover:bg-manila-deep", out && "opacity-80")} />
        <span className="absolute left-2.5 top-2.5">
          <AvailabilityLine availability={tool.availability} isMine={tool.isMine} pill />
        </span>
        <OutStamp availability={tool.availability} />
      </div>
      <div>
        <h3 className="font-medium leading-snug">{tool.name}</h3>
        <p className="text-sm text-ink-faint">
          {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
        </p>
      </div>
      <div className="flex items-center gap-2 text-[13px]">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-manila-deep text-[10px] font-semibold text-ink-soft" aria-hidden>
          {initials(tool.isMine ? "You" : tool.lender.name)}
        </span>
        <span className="truncate font-medium">{tool.isMine ? "You" : tool.lender.name}</span>
        {tool.lender.trusted && <ShieldCheck size={14} className="shrink-0 text-accent" aria-label="Trusted lender" />}
        {tool.lender.area && <span className="truncate text-ink-faint">· {tool.lender.area}</span>}
        {tool.isMine && <Badge className="ml-auto">Your listing</Badge>}
      </div>
    </Link>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}
