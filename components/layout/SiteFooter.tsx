import Link from "next/link";
import { ContactLink } from "@/app/landing";
import { ClientWordmark } from "./ClientWordmark";

export function SiteFooter() {
  return (
    <footer className="plank border-b-0 border-t-[5px] border-t-tag">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 text-[13px] sm:px-5">
        <ClientWordmark />
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 font-bold uppercase tracking-[0.06em]" aria-label="Footer">
          <Link href="/guidelines" className="hover:text-tag">House rules</Link>
          <Link href="/privacy" className="hover:text-tag">Privacy</Link>
          <ContactLink className="hover:text-tag" />
        </nav>
        <p className="w-full text-xs text-manila/70">Runs on LendLoop. Lenders&apos; names are only shown to signed-in members; contact details never are.</p>
      </div>
    </footer>
  );
}
