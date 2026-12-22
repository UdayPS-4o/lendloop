import type { FunctionReturnType } from "convex/server";
import { ChevronRight, MessageSquare, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ToolPhoto } from "@/components/tools/ToolPhoto";
import { SectionTitle } from "@/components/ui/States";
import type { api } from "@/convex/_generated/api";
import { cn, formatRange } from "@/lib/utils";
import { AutomationLine } from "./AutomationLine";
import { LoanActions } from "./LoanActions";
import { LoanStatusBadge } from "./LoanStatusBadge";

export type LoanCardData = FunctionReturnType<typeof api.loans.myRequests>[number];

/** A loan as a lending slip: what, who, when, state — and what you can do next. */
export function LoanCard({ loan }: { loan: LoanCardData }) {
  const viewerRole = loan.counterpart.role === "lender" ? "borrower" : "lender";
  const needsYou = viewerRole === "lender" && loan.status === "pending";
  const person = (
    <Link href={`/neighbours/${loan.counterpart.id}`} className="font-semibold text-ink underline decoration-ink/30 decoration-2 underline-offset-2 hover:decoration-ink">
      {loan.counterpart.name}
    </Link>
  );
  return (
    <article className={cn("sheet relative overflow-hidden", loan.overdue && "border-red")}>
      {(loan.overdue || needsYou) && <div className={cn("h-1", loan.overdue ? "bg-red" : "hazard")} aria-hidden />}
      <div className="grid grid-cols-[3.5rem_1fr] items-start gap-x-4 gap-y-3 p-4 sm:grid-cols-[4rem_1fr_auto] sm:p-5">
        <ToolPhoto url={loan.tool.photoUrl} category={loan.tool.category} name={loan.tool.name} className="aspect-square w-full" iconSize={24} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className=" text-lg font-semibold leading-tight">
              {loan.tool.removed ? loan.tool.name : <Link href={`/tools/${loan.tool._id}`} className="hover:underline">{loan.tool.name}</Link>}
            </h3>
            <LoanStatusBadge status={loan.status} overdue={loan.overdue} startDate={loan.startDate} />
            {loan.tool.removed && <span className="text-xs text-ink-faint">(listing removed)</span>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-1 text-[15px] text-ink-soft">
            {viewerRole === "borrower" ? <>from {person}</> : loan.status === "pending" ? <>{person} would like to borrow it</> : loan.status === "declined" || loan.status === "cancelled" ? <>asked for by {person}</> : <>lent to {person}</>}
            {loan.counterpart.trusted && <ShieldCheck size={14} className="text-shop" aria-label="Trusted lender" />}
          </p>
          <p className="stamp mt-2 inline-block rounded-full bg-manila px-2.5 py-0.5 text-ink-soft">{formatRange(loan.startDate, loan.endDate)}</p>
          {loan.message && <blockquote className="mt-3 border-l border-line pl-3 text-[15px] italic text-ink-soft">“{loan.message}”</blockquote>}
          {loan.decisionNote && (
            <p className="mt-2 text-[15px] text-ink-soft">
              <b className="text-ink">Note:</b> {loan.decisionNote}
            </p>
          )}
          <AutomationLine automation={loan.automation} viewerRole={viewerRole} className="mt-3" />
        </div>
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end sm:justify-start">
          <LoanActions loan={loan} />
          <Link
            href={`/loans/${loan._id}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium no-underline",
              loan.unread ? "border-line bg-ink text-white" : "border-transparent text-ink hover:border-line",
            )}
          >
            <MessageSquare size={14} />
            {loan.unread ? "New message" : "Chat & timeline"}
            <ChevronRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function LoanSection({ title, hint, loans }: { title: string; hint?: string; loans: LoanCardData[] }) {
  if (loans.length === 0) return null;
  return (
    <section>
      <SectionTitle count={loans.length} hint={hint}>
        {title}
      </SectionTitle>
      <div className="space-y-4">
        {loans.map((l) => (
          <LoanCard key={l._id} loan={l} />
        ))}
      </div>
    </section>
  );
}
