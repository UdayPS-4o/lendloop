"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/Field";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS, REPORT_REASON_LABELS, REPORT_REASONS, type ReportReason } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { cn } from "@/lib/utils";

type Target = { toolId: Id<"tools"> } | { userId: Id<"users"> };

/** "Something's wrong": goes privately to the admins. The other person never sees who reported. */
export function ReportDialog({ open, onClose, target, label }: { open: boolean; onClose: () => void; target: Target; label: string }) {
  const create = useMutation(api.reports.create);
  const { run, pending } = useRunner();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");

  async function submit() {
    if (!reason) return;
    const ok = await run("report", () => create({ ...target, reason, note: note.trim() || undefined }), "Thanks — the admins will take a look.");
    if (ok) {
      setReason(null);
      setNote("");
      onClose();
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Report a problem">
      <div className="space-y-4">
        <p className="text-[15px]">
          Tell the admins what&apos;s wrong with {label}. It&apos;s private: nobody else sees that you reported it.
        </p>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-[13px] font-bold uppercase tracking-[0.04em]">What&apos;s the problem?</legend>
          {REPORT_REASONS.map((r) => (
            <label
              key={r}
              className={cn("flex cursor-pointer items-center gap-2 border-2 border-ink px-3 py-2 text-sm font-semibold", reason === r ? "bg-tag" : "bg-panel hover:bg-manila")}
            >
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-[var(--color-ink)]" />
              {REPORT_REASON_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <Field label="Details" htmlFor="report-note" hint={`Optional. What happened, and when. ${note.length}/${LIMITS.reportNote.max}`}>
          <Textarea id="report-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={LIMITS.reportNote.max} className="min-h-20" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} disabled={!reason} loading={pending === "report"}>
            Send report
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
