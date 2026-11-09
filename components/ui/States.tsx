import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Nothing here yet: a dashed outline where something will appear. */
export function EmptyState({ title, body, action, className }: { title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("tag-shadow flex flex-col items-center gap-3 px-6 py-14 text-center", className)}>
      <p className="text-[17px] font-semibold">{title}</p>
      {body && <p className="max-w-md text-ink-faint">{body}</p>}
      {action && <div className="mt-2 flex justify-center">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-manila", className)} />;
}

/** Page title. The eyebrow is a small quiet line above it. */
export function PageHeader({ title, eyebrow, lead, children, className }: { title: string; eyebrow?: string; lead?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-4", className)}>
      <div>
        {eyebrow && <p className="mb-1 text-sm text-ink-faint">{eyebrow}</p>}
        <h1 className="text-[clamp(1.75rem,4vw,2rem)] font-semibold leading-tight tracking-[-0.03em]">{title}</h1>
        {lead && <p className="mt-2 max-w-3xl text-ink-faint">{lead}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Section label used inside pages. */
export function SectionTitle({ children, count, hint }: { children: ReactNode; count?: number; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-lg font-semibold tracking-tight">{children}</h2>
      {count !== undefined && <span className="rounded-full bg-manila px-2 text-xs font-medium leading-5 text-ink-faint">{count}</span>}
      {hint && <span className="text-sm text-ink-faint">{hint}</span>}
    </div>
  );
}
