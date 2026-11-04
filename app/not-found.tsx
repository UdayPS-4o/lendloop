import Link from "next/link";
import { Wordmark } from "@/components/layout/Wordmark";

export default function NotFound() {
  return (
    <main className="pegboard flex min-h-screen flex-col items-center justify-center px-5 text-center">
      <Wordmark href="/" />
      <div className="mt-10 tag-shadow flex h-40 w-56 items-center justify-center bg-board/60">
        <span className="stamp rounded border border-hole px-2 py-1 text-ink-faint">404 · not on the board</span>
      </div>
      <p className="mt-6 max-w-sm text-sm text-ink-soft">That page isn&apos;t hanging where you looked. It may have been moved or never existed.</p>
      <Link href="/" className="mt-5 rounded-lg bg-shop px-4 py-2 text-sm font-semibold text-panel hover:bg-shop-deep">
        Back to LendLoop
      </Link>
    </main>
  );
}
