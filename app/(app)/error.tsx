"use client";

import { ConvexError } from "convex/values";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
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
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="stamp text-ink-faint">{notFound ? "Empty peg" : "Something slipped"}</p>
      <h1 className="mt-2 font-display text-4xl font-extrabold tracking-wide">
        {notFound ? "Nothing hangs here" : "That didn't load"}
      </h1>
      <p className="mt-3 text-sm text-ink-soft">
        {notFound
          ? "This page doesn't exist, was removed, or isn't one you can see."
          : code
            ? errorMessage(error)
            : "The board couldn't reach the server. Check your connection and try again."}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        {!notFound && <Button onClick={() => retry()}>Try again</Button>}
        <Link href="/board">
          <Button variant="secondary">Back to the board</Button>
        </Link>
      </div>
    </div>
  );
}
