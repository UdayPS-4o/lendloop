import type { Metadata } from "next";
import Link from "next/link";
import { ClientWordmark } from "@/components/layout/ClientWordmark";
import { buttonClass } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[#efefec]">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center px-4 sm:px-6">
          <ClientWordmark />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="text-sm font-medium text-ink-faint">404</p>
        <h1 className="mt-2 text-[clamp(2rem,5vw,2.5rem)] font-semibold leading-tight tracking-[-0.03em]">That page isn&apos;t here</h1>
        <p className="mt-3 max-w-sm text-ink-faint">It may have moved, or never existed.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/board" className={buttonClass("primary") + " no-underline"}>
            Go to the board
          </Link>
          <Link href="/" className={buttonClass("secondary") + " no-underline"}>
            Front page
          </Link>
        </div>
      </main>
    </div>
  );
}
