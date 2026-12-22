import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The mark: two hex keys, each an L, one going out and one coming back, closing
 * a loop between them. app/icon.svg and the PNG icons are the same drawing.
 */
export function LoopMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-grid size-7 shrink-0 place-items-center rounded-lg bg-accent", className)} aria-hidden>
      <svg viewBox="0 0 32 32" className="size-full" fill="none" stroke="#fff" strokeWidth="3.9">
        <g transform="rotate(45 16 16)">
          <path d="M9.8 6.2v12.4a5.2 5.2 0 0 0 5.2 5.2h1.7" />
          <path d="M22.2 25.8V13.4A5.2 5.2 0 0 0 17 8.2h-1.7" />
        </g>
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
