import Link from "next/link";
import { cn } from "@/lib/utils";

/** The loop: a tool going out and coming back. */
export function LoopMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect x="1.5" y="1.5" width="29" height="29" fill="var(--color-tag)" stroke="var(--color-ink)" strokeWidth="3" />
      <path d="M23 12.2A8 8 0 1 0 24 17" fill="none" stroke="var(--color-ink)" strokeWidth="3.4" strokeLinecap="square" />
      <path d="M25.5 7.8v5.4h-5.4" fill="none" stroke="var(--color-ink)" strokeWidth="3.4" strokeLinecap="square" />
    </svg>
  );
}

/**
 * The sign over the door. Shows the community's own name; "LendLoop" is the
 * fallback when a deployment hasn't been named yet.
 */
export function Wordmark({ href = "/", name, className, compact = false }: { href?: string; name?: string; className?: string; compact?: boolean }) {
  const label = name?.trim() || "LendLoop";
  return (
    <Link href={href} className={cn("group inline-flex min-w-0 items-center gap-2.5", className)} aria-label={`${label} home`}>
      <LoopMark className="shrink-0 transition-transform duration-500 group-hover:rotate-[-90deg] motion-reduce:transition-none" />
      <span className={cn("truncate font-stencil text-[22px] font-black uppercase leading-none tracking-[0.05em] text-tag sm:text-[26px]", compact && "max-sm:sr-only")}>
        {label}
      </span>
    </Link>
  );
}
