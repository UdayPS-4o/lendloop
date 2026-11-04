"use client";

import { usePaginatedQuery } from "convex/react";
import { BellRing } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LoanStatusBadge } from "@/components/loans/LoanStatusBadge";
import { Button } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { LOAN_STATUSES, type LoanStatus } from "@/convex/lib/domain";
import { cn, formatRange, timeAgo } from "@/lib/utils";

const LABEL: Record<LoanStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  returned: "Returned",
  declined: "Declined",
  cancelled: "Cancelled",
};

export default function AdminLoansPage() {
  const [status, setStatus] = useState<LoanStatus | undefined>();
  const { results, status: loadStatus, loadMore } = usePaginatedQuery(api.admin.loans, { status }, { initialNumItems: 25 });

  return (
    <>
      <PageHeader eyebrow="Read-only across the neighbourhood" title="All loans" />
      <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {[undefined, ...LOAN_STATUSES].map((s) => (
          <button
            key={s ?? "all"}
            onClick={() => setStatus(s)}
            aria-pressed={status === s}
            className={cn(
              "rounded-full border px-3 py-1 text-[13px] font-medium",
              status === s ? "border-ink bg-ink text-panel" : "border-line bg-panel text-ink-soft hover:text-ink",
            )}
          >
            {s ? LABEL[s] : "All"}
          </button>
        ))}
      </div>
      {loadStatus === "LoadingFirstPage" ? (
        <Skeleton className="h-64" />
      ) : results.length === 0 ? (
        <EmptyState title="No loans here" body="Nothing matches that filter yet." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-line text-[11px] text-ink-faint">
              <tr>
                <th className="px-5 py-2.5 font-medium">Tool</th>
                <th className="px-2 py-2.5 font-medium">Lender → borrower</th>
                <th className="px-2 py-2.5 font-medium">Dates</th>
                <th className="px-2 py-2.5 font-medium">Status</th>
                <th className="px-2 py-2.5 font-medium">Reminders</th>
                <th className="px-5 py-2.5 font-medium">Requested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {results.map((l) => (
                <tr key={l._id} className={cn(l.overdue && "bg-brick-soft/40")}>
                  <td className="px-5 py-2.5 font-semibold">{l.toolName}</td>
                  <td className="px-2 py-2.5 text-ink-soft">
                    {l.lender} → {l.borrower}
                  </td>
                  <td className="stamp px-2 py-2.5">{formatRange(l.startDate, l.endDate)}</td>
                  <td className="px-2 py-2.5">
                    <LoanStatusBadge status={l.status} overdue={l.overdue} startDate={l.startDate} />
                  </td>
                  <td className="px-2 py-2.5">
                    {l.reminderCount > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[#7a5a00]">
                        <BellRing size={12} /> {l.reminderCount}
                      </span>
                    ) : (
                      <span className="text-ink-faint">—</span>
                    )}
                  </td>
                  <td className="px-5 py-2.5 text-ink-soft">{timeAgo(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {loadStatus === "CanLoadMore" && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => loadMore(25)}>
            Load more
          </Button>
        </div>
      )}
      <p className="mt-6 text-xs text-ink-faint">
        Admins can see every loan but can&apos;t approve, decline or return on someone&apos;s behalf — those stay with the lender.{" "}
        <Link href="/admin/audit" className="underline">Every admin action is in the audit log.</Link>
      </p>
    </>
  );
}
