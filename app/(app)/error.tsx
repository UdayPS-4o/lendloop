"use client";

import { ConvexError } from "convex/values";
import Link from "next/link";
import { Button, buttonClass } from "@/components/ui/Button";
import { errorMessage } from "@/lib/utils";

/**
 * Convex queries throw typed errors into React; this turns them into
 * directions. NOT_FOUND covers both "doesn't exist" and "not yours" — the
 * server deliberately doesn't tell them apart.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const code = error instanceof ConvexError ? (error.data as { code?: string })?.code : undefined;
  const notFound = code === "NOT_FOUND" || (error instanceof Error && /ArgumentValidationError|Value does not match validator/.test(error.message));

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-12 text-center">
      <div className={notFound ? "tag-shadow grid h-36 w-44 place-items-center" : "hazard h-4 w-56 border-2 border-ink"} aria-hidden>
        {notFound && <span className="font-stencil text-5xl font-black">?</span>}
      </div>
      <h1 className="mt-8 font-stencil text-5xl font-black uppercase leading-none">{notFound ? "Nothing hangs here" : "That didn't load"}</h1>
      <p className="mt-4 text-[15px] font-semibold">
        <span className="on-board">
          {notFound
            ? "This page doesn't exist, was taken down, or isn't one you can see."
            : code
              ? errorMessage(error)
              : "The library couldn't reach the server. Check your connection and try again."}
        </span>
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {!notFound && <Button onClick={() => retry()}>Try again</Button>}
        <Link href="/board" className={buttonClass(notFound ? "primary" : "secondary")}>
          Back to the board
        </Link>
      </div>
    </div>
  );
}
