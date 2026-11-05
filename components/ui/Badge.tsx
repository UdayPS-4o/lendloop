import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "green" | "yellow" | "red" | "ink";

/** Little printed labels, like the ones on a parts drawer. */
const TONES: Record<Tone, string> = {
  neutral: "bg-panel text-ink-soft border-ink/40",
  green: "bg-moss text-shop-deep border-shop",
  yellow: "bg-tag text-ink border-ink",
  red: "bg-red text-white border-ink",
  ink: "bg-ink text-tag border-ink",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border-[1.5px] px-1.5 py-px font-mono text-[10.5px] font-semibold uppercase leading-4 tracking-[0.06em]",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Count sticker for nav items: red dot with a number. */
export function Count({ n, className }: { n: number | undefined; className?: string }) {
  if (!n) return null;
  return (
    <span
      className={cn(
        "inline-grid min-w-5 place-items-center rounded-full border-2 border-ink bg-red px-1 font-mono text-[10.5px] font-bold leading-4 text-white",
        className,
      )}
      aria-label={`${n} new`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}
