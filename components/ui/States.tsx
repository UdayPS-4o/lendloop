import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Nothing here yet: a painted outline where something will hang. */
export function EmptyState({ title, body, action, className }: { title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("tag-shadow px-6 py-12 text-center", className)}>
      <p className="font-stencil text-3xl font-black uppercase tracking-[0.03em] text-ink">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-md text-[15px] font-medium text-ink">{body}</p>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse bg-ink/15", className)} />;
}

/**
 * Page title, stencilled straight onto the board. The eyebrow is a strip of
 * yellow label tape.
 */
export function PageHeader({ title, eyebrow, lead, children, className }: { title: string; eyebrow?: string; lead?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-4", className)}>
      <div>
        {eyebrow && <p className="stamp mb-2 inline-block bg-ink px-2 py-0.5 text-tag">{eyebrow}</p>}
        <h1 className="font-stencil text-[clamp(2.6rem,6vw,4.25rem)] font-black uppercase leading-[0.9] tracking-[0.01em] text-ink">{title}</h1>
        {lead && (
          <p className="mt-3 max-w-3xl text-[14.5px] font-medium leading-[1.75] text-ink">
            <span className="on-board">{lead}</span>
          </p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Section label used inside pages, on the board. */
export function SectionTitle({ children, count, hint }: { children: ReactNode; count?: number; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.03em] text-ink">{children}</h2>
      {count !== undefined && <span className="stamp bg-ink px-1.5 py-px text-manila">{count}</span>}
      {hint && <span className="on-board text-[13px] font-medium text-ink">{hint}</span>}
    </div>
  );
}
