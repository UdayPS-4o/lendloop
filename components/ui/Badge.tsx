import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "green" | "yellow" | "red" | "ink";
const TONES: Record<Tone, string> = {
  neutral: "bg-ink/5 text-ink-soft",
  green: "bg-moss text-shop-deep",
  yellow: "bg-tag-soft text-[#6b5000]",
  red: "bg-brick-soft text-brick",
  ink: "bg-ink text-panel",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-4", TONES[tone], className)}>
      {children}
    </span>
  );
}
