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

export type ListingTarget = { _id: Id<"tools">; name: string; lender: string };
export type MemberTarget = { _id: Id<"users">; name: string };

/** Take a listing off the board, with a reason for the audit log. */
export function RemoveListingDialog({ target, onClose, onDone }: { target: ListingTarget | null; onClose: () => void; onDone?: () => void }) {
  const remove = useMutation(api.admin.removeListing);
  const { run, pending } = useRunner();
  const [reason, setReason] = useState("");
  const short = reason.trim().length < LIMITS.removalReason.min;

  async function submit() {
    if (!target || short) return;
    const r = await run("remove", () => remove({ toolId: target._id, reason }), (res) =>
      `Removed.${res.affectedRequests ? ` ${res.affectedRequests} affected ${res.affectedRequests === 1 ? "request was" : "requests were"} closed and notified.` : ""}`,
    );
    if (r) {
      setReason("");
      onDone?.();
      onClose();
    }
  }

  return (
    <Dialog open={target !== null} onClose={onClose} title="Remove listing">
      {target && (
        <div className="space-y-4">
          <p className="text-[15px]">
            <b>{target.name}</b> by {target.lender} comes off the board. Pending requests are declined and future bookings cancelled; a loan that&apos;s out right now
            stays open.
          </p>
          <Field label="Reason" htmlFor="removal-reason" hint={`${LIMITS.removalReason.min}–${LIMITS.removalReason.max} characters. Saved with the listing; the audit log records that you removed it.`}>
            <Textarea
              id="removal-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={LIMITS.removalReason.max}
              placeholder="e.g. Not a tool — the listing is an advert."
              className="min-h-20"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Keep it
            </Button>
            <Button variant="danger" onClick={submit} disabled={short} loading={pending === "remove"}>
              Remove listing
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Suspend a member: reversible, explained to them, and it takes their listings down. */
export function SuspendDialog({ target, onClose, onDone }: { target: MemberTarget | null; onClose: () => void; onDone?: () => void }) {
  const suspend = useMutation(api.members.suspend);
  const { run, pending } = useRunner();
  const [reason, setReason] = useState("");
  const first = target?.name.split(" ")[0] ?? "";

  async function submit() {
    if (!target || !reason.trim()) return;
    const r = await run("suspend", () => suspend({ userId: target._id, reason }), (res) =>
      `${first} is suspended. ${res.listingsRemoved} ${res.listingsRemoved === 1 ? "listing" : "listings"} taken down, ${res.requestsCancelled} upcoming ${res.requestsCancelled === 1 ? "request" : "requests"} cancelled.`,
    );
    if (r) {
      setReason("");
      onDone?.();
      onClose();
    }
  }

  return (
    <Dialog open={target !== null} onClose={onClose} title={`Suspend ${first}?`}>
      {target && (
        <div className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-[15px]">
            <li>Their listings come off the board and requests that haven&apos;t started are cancelled (the other person is told).</li>
            <li>Loans already out stay open so tools can still come home.</li>
            <li>They see your reason when they sign in. You can reinstate them any time.</li>
          </ul>
          <Field label={`Reason, shown to ${first}`} htmlFor="suspend-reason" hint={`Up to ${LIMITS.statusReason.max} characters. Also kept in the audit log.`}>
            <Textarea
              id="suspend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={LIMITS.statusReason.max}
              placeholder="e.g. Three tools returned weeks late without a word."
              className="min-h-20"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submit} disabled={!reason.trim()} loading={pending === "suspend"}>
              Suspend {first}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
