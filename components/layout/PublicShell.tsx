import Link from "next/link";
import type { ReactNode } from "react";
import { JoinCta, SignInLink } from "@/app/landing";
import { ClientWordmark } from "./ClientWordmark";
import { SiteFooter } from "./SiteFooter";

const NAV = [
  ["What's available", "/#shelf"],
  ["How it works", "/#how"],
  ["Trust & privacy", "/#trust"],
] as const;

/** Chrome for the pages anyone can read: front page, house rules, privacy, invites. */
export function PublicShell({ children, invited = false }: { children: ReactNode; invited?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[#efefec]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-4 px-4 py-3.5 sm:px-6">
          <ClientWordmark />
          <nav aria-label="Main" className="ml-3 hidden flex-1 items-center gap-0.5 lg:flex">
            {NAV.map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-ink-faint no-underline hover:bg-manila hover:text-ink">
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <SignInLink />
            <JoinCta size="md" invited={invited} />
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      <SiteFooter />
    </div>
  );
}

/** A readable page of prose. */
export function ProsePage({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="flex-1">
      <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-12 sm:px-6">
        <p className="mb-2 text-sm text-ink-faint">{eyebrow}</p>
        <h1 className="text-[clamp(2rem,5vw,2.5rem)] font-semibold leading-tight tracking-[-0.03em]">{title}</h1>
        <div className="sheet mt-8 p-6 sm:p-8">{children}</div>
      </div>
    </div>
  );
}
