import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "green" | "yellow" | "red" | "ink";

/** Small status pills. Teal = good, amber = needs a look, red = late. */
const TONES: Record<Tone, string> = {
  neutral: "bg-manila text-ink-faint",
  green: "bg-moss text-shop-deep",
  yellow: "bg-loan text-loan-ink",
  red: "bg-brick-soft text-brick",
  ink: "bg-ink text-white",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** Count badge for nav items. */
export function Count({ n, className }: { n: number | undefined; className?: string }) {
  if (!n) return null;
  return (
    <span
      className={cn("inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-none text-white", className)}
      aria-label={`${n} new`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}
