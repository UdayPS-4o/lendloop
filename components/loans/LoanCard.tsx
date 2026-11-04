import type { FunctionReturnType } from "convex/server";
import { ChevronRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import type { api } from "@/convex/_generated/api";
import { cn, formatRange } from "@/lib/utils";
import { AutomationLine } from "./AutomationLine";
import { LoanActions } from "./LoanActions";
import { LoanStatusBadge } from "./LoanStatusBadge";

export type LoanCardData = FunctionReturnType<typeof api.loans.myRequests>[number];

/** A loan as a lending slip: what, who, when, state — and what you can do next. */
export function LoanCard({ loan }: { loan: LoanCardData }) {
  const viewerRole = loan.counterpart.role === "lender" ? "borrower" : "lender";
  const headline =
    viewerRole === "borrower"
      ? `from ${loan.counterpart.name}`
      : loan.status === "pending"
        ? `${loan.counterpart.name} would like to borrow it`
        : `lent to ${loan.counterpart.name}`;
  return (
    <article
      className={cn(
        "relative overflow-hidden rounded-xl border bg-panel",
        loan.overdue ? "border-brick/40" : loan.status === "pending" && viewerRole === "lender" ? "border-tag" : "border-line",
      )}
    >
      {loan.overdue && <span className="absolute inset-y-0 left-0 w-1 bg-brick" aria-hidden />}
      {!loan.overdue && loan.status === "pending" && viewerRole === "lender" && <span className="absolute inset-y-0 left-0 w-1 bg-tag" aria-hidden />}
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-moss text-shop">
          <CategoryIcon category={loan.tool.category} size={20} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-ink">
              {loan.tool.removed ? <span>{loan.tool.name}</span> : <Link href={`/tools/${loan.tool._id}`} className="hover:text-shop">{loan.tool.name}</Link>}
            </h3>
            <LoanStatusBadge status={loan.status} overdue={loan.overdue} startDate={loan.startDate} />
            {loan.tool.removed && <span className="text-xs text-ink-faint">(listing removed)</span>}
          </div>
          <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-ink-soft">
            {headline}
            {loan.counterpart.trusted && <ShieldCheck size={13} className="text-shop" aria-label="Trusted lender" />}
          </p>
          <p className="stamp mt-2 text-ink">{formatRange(loan.startDate, loan.endDate)}</p>
          {loan.message && (
            <blockquote className="mt-3 border-l-2 border-line pl-3 text-sm italic text-ink-soft">“{loan.message}”</blockquote>
          )}
          {loan.decisionNote && (
            <p className="mt-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Note:</span> {loan.decisionNote}
            </p>
          )}
          <AutomationLine automation={loan.automation} viewerRole={viewerRole} className="mt-3" />
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <LoanActions loan={loan} />
          <Link href={`/loans/${loan._id}`} className="inline-flex items-center gap-0.5 text-xs font-semibold text-ink-soft hover:text-shop">
            Timeline <ChevronRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function LoanSection({ title, hint, loans }: { title: string; hint?: string; loans: LoanCardData[] }) {
  if (loans.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-baseline gap-3">
        <h2 className="font-display text-2xl font-bold tracking-wide">{title}</h2>
        <span className="stamp text-ink-faint">{loans.length}</span>
        {hint && <span className="text-xs text-ink-faint">{hint}</span>}
      </div>
      <div className="space-y-3">
        {loans.map((l) => (
          <LoanCard key={l._id} loan={l} />
        ))}
      </div>
    </section>
  );
}
