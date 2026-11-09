import Link from "next/link";
import { ContactLink } from "@/app/landing";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#efefec]">
      <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-7 text-sm text-ink-faint">
        <span>© {new Date().getFullYear()} LendLoop</span>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Footer">
          <Link href="/privacy" className="text-ink-faint no-underline hover:text-ink">
            Privacy
          </Link>
          <Link href="/guidelines" className="text-ink-faint no-underline hover:text-ink">
            Community rules
          </Link>
          <ContactLink className="text-ink-faint no-underline hover:text-ink" />
        </nav>
        <p className="w-full text-xs">Lenders&apos; names are only shown to signed-in members; contact details never are.</p>
      </div>
    </footer>
  );
}
