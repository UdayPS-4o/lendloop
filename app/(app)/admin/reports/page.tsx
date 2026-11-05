"use client";

import { useMutation, useQuery } from "convex/react";
import { Flag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { type ListingTarget, type MemberTarget, RemoveListingDialog, SuspendDialog } from "@/components/admin/Moderation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useRunner } from "@/lib/useAction";
import { cn, timeAgo } from "@/lib/utils";

export default function ReportsPage() {
  const [status, setStatus] = useState<"open" | "closed">("open");
  const reports = useQuery(api.reports.list, { status });
  const resolve = useMutation(api.reports.resolve);
  const { run, pending } = useRunner();
  const [removing, setRemoving] = useState<{ listing: ListingTarget; reportId: Id<"reports"> } | null>(null);
  const [suspending, setSuspending] = useState<{ member: MemberTarget; reportId: Id<"reports"> } | null>(null);

  // Taking the action closes the report it came from.
  const close = (reportId: Id<"reports">) => resolve({ reportId, outcome: "resolved" }).catch(() => {});

  return (
    <>
      <PageHeader
        eyebrow="Flagged by members"
        title="Reports"
        lead="Reporters stay anonymous to the person reported. Decide what happened, act if needed, then close the report — every step lands in the audit log."
      >
        <div className="flex border-[2.5px] border-ink bg-panel" role="group" aria-label="Show">
          {(["open", "closed"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              aria-pressed={status === s}
              className={cn("px-3 py-1.5 text-[13px] font-bold uppercase tracking-[0.05em]", status === s ? "bg-ink text-tag" : "text-ink hover:bg-tag")}
            >
              {s === "open" ? "Open" : "Closed"}
            </button>
          ))}
        </div>
      </PageHeader>

      {reports === undefined ? (
        <Skeleton className="h-48" />
      ) : reports.length === 0 ? (
        <EmptyState title={status === "open" ? "Nothing flagged" : "No closed reports"} body={status === "open" ? "When a member reports a listing or a neighbour, it shows up here." : undefined} />
      ) : (
        <ul className="space-y-4">
          {reports.map((r) => {
            const isTool = r.target.type === "tool";
            // A listing that's still up means its lender is still a member.
            const canSuspend = !!r.target.personId && r.target.personRole !== "admin" && r.target.stillActive;
            return (
              <li key={r._id} className="sheet">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
                  <span className="grid size-10 shrink-0 place-items-center border-2 border-ink bg-red text-white">
                    <Flag size={18} strokeWidth={2.5} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="yellow">{r.reasonLabel}</Badge>
                      <span className="stamp text-[10px] text-ink-faint">
                        {isTool ? "Listing" : "Neighbour"} · {timeAgo(r.createdAt)} · from {r.reporter}
                      </span>
                      {r.status !== "open" && <Badge tone={r.status === "resolved" ? "green" : "neutral"}>{r.status === "resolved" ? "Handled" : "Dismissed"}</Badge>}
                    </div>
                    <p className="mt-2 font-display text-2xl font-extrabold uppercase leading-tight">
                      {isTool && r.target.toolId && r.target.stillActive ? (
                        <Link href={`/tools/${r.target.toolId}`} className="hover:underline">
                          {r.target.label}
                        </Link>
                      ) : isTool ? (
                        r.target.label
                      ) : (
                        r.target.personName
                      )}
                      {!r.target.stillActive && <span className="ml-2 align-middle font-sans text-[12px] font-semibold normal-case text-ink-faint">({isTool ? "no longer listed" : "no longer a member"})</span>}
                    </p>
                    {isTool && (
                      <p className="text-[14px] text-ink-soft">
                        Listed by{" "}
                        {r.target.personId ? (
                          <Link href={`/neighbours/${r.target.personId}`} className="font-semibold underline decoration-2 underline-offset-2">
                            {r.target.personName}
                          </Link>
                        ) : (
                          r.target.personName
                        )}
                      </p>
                    )}
                    {r.note ? (
                      <blockquote className="mt-3 border-l-4 border-ink/30 pl-3 text-[15px] text-ink">“{r.note}”</blockquote>
                    ) : (
                      <p className="mt-3 text-[13px] text-ink-faint">No details given.</p>
                    )}
                  </div>
                  {r.status === "open" && (
                    <div className="flex flex-wrap gap-2 sm:max-w-[17rem] sm:justify-end">
                      {isTool && r.target.toolId && r.target.stillActive && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setRemoving({ reportId: r._id, listing: { _id: r.target.toolId!, name: r.target.label, lender: r.target.personName } })}
                        >
                          Remove listing
                        </Button>
                      )}
                      {canSuspend && (
                        <Button size="sm" variant="secondary" onClick={() => setSuspending({ reportId: r._id, member: { _id: r.target.personId!, name: r.target.personName } })}>
                          Suspend {r.target.personName.split(" ")[0]}
                        </Button>
                      )}
                      <Button size="sm" variant="dark" loading={pending === `res${r._id}`} onClick={() => run(`res${r._id}`, () => resolve({ reportId: r._id, outcome: "resolved" }), "Marked handled")}>
                        Mark handled
                      </Button>
                      <Button size="sm" variant="ghost" loading={pending === `dis${r._id}`} onClick={() => run(`dis${r._id}`, () => resolve({ reportId: r._id, outcome: "dismissed" }), "Dismissed")}>
                        Dismiss
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <RemoveListingDialog target={removing?.listing ?? null} onClose={() => setRemoving(null)} onDone={() => removing && close(removing.reportId)} />
      <SuspendDialog target={suspending?.member ?? null} onClose={() => setSuspending(null)} onDone={() => suspending && close(suspending.reportId)} />
    </>
  );
}
