import Link from "next/link";
import { cn } from "@/lib/utils";

/** The loop: two rings, a tool going out and coming back. */
export function LoopMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-grid size-7 shrink-0 place-items-center rounded-lg bg-accent", className)} aria-hidden>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2">
        <circle cx="9" cy="12" r="5" />
        <circle cx="15" cy="12" r="5" />
      </svg>
    </span>
  );
}

/**
 * The name over the door. Shows the community's own name; "LendLoop" is the
 * fallback when a deployment hasn't been named yet.
 */
export function Wordmark({ href = "/", name, className, compact = false }: { href?: string; name?: string; className?: string; compact?: boolean }) {
  const label = name?.trim() || "LendLoop";
  return (
    <Link href={href} className={cn("inline-flex min-w-0 items-center gap-2.5 text-ink no-underline", className)} aria-label={`${label} home`}>
      <LoopMark />
      <span className={cn("truncate text-[17px] font-semibold tracking-[-0.01em]", compact && "max-sm:sr-only")}>{label}</span>
    </Link>
  );
}
