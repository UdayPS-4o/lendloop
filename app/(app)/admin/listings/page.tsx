"use client";

import { useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/Field";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS, LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { timeAgo } from "@/lib/utils";

export default function AdminListingsPage() {
  const listings = useQuery(api.admin.listings);
  const [target, setTarget] = useState<{ _id: Id<"tools">; name: string; lender: string } | null>(null);

  return (
    <>
      <PageHeader eyebrow="Moderation" title="Listings" />
      {listings === undefined ? (
        <Skeleton className="h-64" />
      ) : listings.length === 0 ? (
        <EmptyState title="No active listings" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {listings.map((t) => (
            <li key={t._id} className="flex gap-4 rounded-xl border border-line bg-panel p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-moss text-shop">
                <CategoryIcon category={t.category} size={18} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/tools/${t._id}`} className="font-semibold hover:text-shop">
                  {t.name}
                </Link>
                <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-soft">{t.description}</p>
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-ink-faint">
                  {CATEGORY_LABELS[t.category]} · {t.lender}
                  {t.lenderTrusted && <ShieldCheck size={12} className="text-shop" />} · listed {timeAgo(t.createdAt)}
                </p>
              </div>
              <Button size="sm" variant="danger" className="self-start" onClick={() => setTarget(t)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <RemoveDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}

function RemoveDialog({ target, onClose }: { target: { _id: Id<"tools">; name: string; lender: string } | null; onClose: () => void }) {
  const remove = useMutation(api.admin.removeListing);
  const { run, pending } = useRunner();
  const [reason, setReason] = useState("");
  const short = reason.trim().length < LIMITS.removalReason.min;

  async function submit() {
    if (!target || short) return;
    const r = await run("remove", () => remove({ toolId: target._id, reason }), (res) =>
      `Removed. ${res.affectedRequests ? `${res.affectedRequests} affected ${res.affectedRequests === 1 ? "request was" : "requests were"} closed and notified.` : ""}`,
    );
    if (r) {
      setReason("");
      onClose();
    }
  }

  return (
    <Dialog open={target !== null} onClose={onClose} title="Remove listing">
      {target && (
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">
            <span className="font-semibold text-ink">{target.name}</span> by {target.lender} comes off the board. Pending requests are declined and future
            bookings cancelled; a loan that&apos;s out right now stays open. The reason goes in the audit log.
          </p>
          <Field label="Reason" htmlFor="removal-reason" hint={`${LIMITS.removalReason.min}–${LIMITS.removalReason.max} characters. Recorded with your name.`}>
            <Textarea
              id="removal-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={LIMITS.removalReason.max}
              placeholder="e.g. Not a tool — listing is an advert."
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
