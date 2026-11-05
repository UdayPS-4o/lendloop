import type { ReactNode } from "react";
import { JoinCta, SignInLink } from "@/app/landing";
import { ClientWordmark } from "./ClientWordmark";
import { SiteFooter } from "./SiteFooter";

/** Chrome for the pages anyone can read: front page, house rules, privacy, invites. */
export function PublicShell({ children, invited = false }: { children: ReactNode; invited?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="plank">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-5">
          <ClientWordmark compact />
          <div className="flex shrink-0 items-center gap-4">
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

/** A readable page of prose on the board. */
export function ProsePage({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="pegboard flex-1">
      <div className="mx-auto w-full max-w-3xl px-4 pb-20 pt-10 sm:px-5">
        <p className="stamp mb-3 inline-block bg-ink px-2 py-1 text-tag">{eyebrow}</p>
        <h1 className="font-stencil text-[clamp(2.8rem,7vw,4.8rem)] font-black uppercase leading-[0.88]">{title}</h1>
        <div className="sheet mt-8 p-6 sm:p-8">{children}</div>
      </div>
    </div>
  );
}
