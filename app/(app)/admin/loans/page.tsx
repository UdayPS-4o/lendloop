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
      <PageHeader eyebrow="Read-only across the library" title="Loans" />
      <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {[undefined, ...LOAN_STATUSES].map((s) => (
          <button
            key={s ?? "all"}
            onClick={() => setStatus(s)}
            aria-pressed={status === s}
            className={cn(
              "border-2 border-ink px-2.5 py-1 text-[12.5px] font-bold uppercase tracking-[0.04em]",
              status === s ? "bg-ink text-tag" : "bg-manila text-ink hover:bg-panel",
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
        <div className="sheet overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="stamp border-b-[2.5px] border-ink bg-manila text-[10.5px] text-ink">
              <tr>
                <th className="px-5 py-2.5 font-medium">Tool</th>
                <th className="px-2 py-2.5 font-medium">Lender → borrower</th>
                <th className="px-2 py-2.5 font-medium">Dates</th>
                <th className="px-2 py-2.5 font-medium">Status</th>
                <th className="px-2 py-2.5 font-medium">Reminders</th>
                <th className="px-5 py-2.5 font-medium">Requested</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-dashed divide-ink/15">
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
                      <span className="inline-flex items-center gap-1 font-bold text-ink">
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
      <p className="mt-6 text-[13px] font-medium leading-[1.75] text-ink">
        <span className="on-board">
        Admins can see every loan but can&apos;t approve, decline or return on someone&apos;s behalf — those stay with the lender.{" "}
        <Link href="/admin/audit" className="underline">Every admin action is in the audit log.</Link>
        </span>
      </p>
    </>
  );
}
