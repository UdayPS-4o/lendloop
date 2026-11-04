"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/Field";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { cn } from "@/lib/utils";

type LoanForActions = {
  _id: Id<"loans">;
  actions: string[];
  tool: { name: string };
  counterpart: { name: string };
};

type Confirmable = "decline" | "cancel" | "markReturned";

const COPY: Record<Confirmable, { title: string; body: (l: LoanForActions) => string; confirm: string; done: string; note?: boolean }> = {
  decline: {
    title: "Decline this request?",
    body: (l) => `${first(l.counterpart.name)} will be told you can't lend the ${l.tool.name} for these dates.`,
    confirm: "Decline request",
    done: "Request declined",
    note: true,
  },
  cancel: {
    title: "Cancel your request?",
    body: (l) => `${first(l.counterpart.name)} will be told you no longer need the ${l.tool.name}.`,
    confirm: "Cancel request",
    done: "Request cancelled",
  },
  markReturned: {
    title: "Mark as returned?",
    body: (l) => `Confirm the ${l.tool.name} is back with you. ${first(l.counterpart.name)} will get a thank-you note and the dates free up.`,
    confirm: "Mark returned",
    done: "Marked returned",
  },
};

function first(name: string) {
  return name.split(" ")[0];
}

/**
 * Renders exactly the actions the server says the viewer may take on this
 * loan (`loan.actions` comes from `capabilities()` in convex/loans.ts). The
 * mutations re-check the same function, so a stale button just gets a clear
 * error rather than doing something it shouldn't.
 */
export function LoanActions({ loan, size = "sm", className }: { loan: LoanForActions; size?: "sm" | "md"; className?: string }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const cancel = useMutation(api.loans.cancel);
  const markReturned = useMutation(api.loans.markReturned);
  const { run, pending } = useRunner();
  const [confirming, setConfirming] = useState<Confirmable | null>(null);
  const [note, setNote] = useState("");

  if (loan.actions.length === 0) return null;
  const has = (a: string) => loan.actions.includes(a);

  async function onApprove() {
    await run("approve", () => approve({ loanId: loan._id }), (r) =>
      r.autoDeclined > 0
        ? `Approved. ${r.autoDeclined} overlapping ${r.autoDeclined === 1 ? "request was" : "requests were"} declined automatically.`
        : `Approved — ${first(loan.counterpart.name)} will get a note.`,
    );
  }

  async function onConfirm() {
    if (!confirming) return;
    const copy = COPY[confirming];
    const fn =
      confirming === "decline"
        ? () => decline({ loanId: loan._id, note: note.trim() || undefined })
        : confirming === "cancel"
          ? () => cancel({ loanId: loan._id })
          : () => markReturned({ loanId: loan._id });
    const ok = await run(confirming, async () => {
      await fn();
      return true;
    }, copy.done);
    if (ok) {
      setConfirming(null);
      setNote("");
    }
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {has("approve") && (
        <Button size={size} onClick={onApprove} loading={pending === "approve"}>
          Approve
        </Button>
      )}
      {has("decline") && (
        <Button size={size} variant="secondary" onClick={() => setConfirming("decline")}>
          Decline
        </Button>
      )}
      {has("markReturned") && (
        <Button size={size} onClick={() => setConfirming("markReturned")}>
          Mark returned
        </Button>
      )}
      {has("cancel") && (
        <Button size={size} variant="ghost" onClick={() => setConfirming("cancel")}>
          Cancel request
        </Button>
      )}

      <Dialog open={confirming !== null} onClose={() => setConfirming(null)} title={confirming ? COPY[confirming].title : ""}>
        {confirming && (
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">{COPY[confirming].body(loan)}</p>
            {COPY[confirming].note && (
              <Field label="Add a reason" htmlFor={`note-${loan._id}`} hint={`Optional — shown to ${first(loan.counterpart.name)} in the app, never emailed.`}>
                <Textarea
                  id={`note-${loan._id}`}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={LIMITS.decisionNote.max}
                  placeholder="e.g. I need it myself that weekend."
                  className="min-h-20"
                />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirming(null)}>
                Keep it
              </Button>
              <Button variant={confirming === "markReturned" ? "primary" : "danger"} onClick={onConfirm} loading={pending === confirming}>
                {COPY[confirming].confirm}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
