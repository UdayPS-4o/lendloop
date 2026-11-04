import Link from "next/link";

/** Stencilled wordmark — like the name sprayed on a shed's tool board. */
export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2 text-ink" aria-label="LendLoop home">
      <svg viewBox="0 0 32 32" className="size-7 text-shop transition-transform duration-500 group-hover:rotate-[-25deg] motion-reduce:transition-none" aria-hidden>
        <path d="M24.5 11.5A10 10 0 1 0 26 17" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M27.5 7.5v6h-6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16" cy="16" r="3" fill="var(--color-tag)" />
      </svg>
      <span className="font-stencil text-[26px] font-extrabold uppercase leading-none tracking-[0.06em]">LendLoop</span>
    </Link>
  );
}
