import Link from "next/link";
import { ClientWordmark } from "@/components/layout/ClientWordmark";
import { buttonClass } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="plank">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-5">
          <ClientWordmark />
        </div>
      </header>
      <main className="pegboard flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <div className="tag-shadow grid h-48 w-60 place-items-center">
          <span className="font-stencil text-7xl font-black text-ink">404</span>
        </div>
        <h1 className="mt-8 font-stencil text-5xl font-black uppercase leading-none">Nothing on this hook</h1>
        <p className="mt-4 max-w-sm text-[15px] font-semibold">
          <span className="on-board">That page isn&apos;t hanging where you looked. It may have moved, or never existed.</span>
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/board" className={buttonClass("primary")}>
            Go to the board
          </Link>
          <Link href="/" className={buttonClass("secondary")}>
            Front page
          </Link>
        </div>
      </main>
    </div>
  );
}
