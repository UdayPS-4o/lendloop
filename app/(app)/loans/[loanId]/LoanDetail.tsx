"use client";

import { useQuery } from "convex/react";
import { ArrowLeft, BellRing, CircleDot, Workflow } from "lucide-react";
import Link from "next/link";
import { AutomationLine } from "@/components/loans/AutomationLine";
import { LoanActions } from "@/components/loans/LoanActions";
import { LoanStatusBadge } from "@/components/loans/LoanStatusBadge";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { cn, formatRange, timeAgo } from "@/lib/utils";

const KIND_ICON = { status: CircleDot, automation: Workflow, reminder: BellRing } as const;
const TONE_DOT = {
  neutral: "bg-panel text-ink-faint border-line",
  ok: "bg-moss text-shop border-shop/30",
  warn: "bg-tag-soft text-[#7a5a00] border-tag",
  error: "bg-brick-soft text-brick border-brick/40",
} as const;

export function LoanDetail({ loanId }: { loanId: Id<"loans"> }) {
  const data = useQuery(api.loans.get, { loanId });
  if (data === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  const { loan, timeline } = data;
  const viewerRole = loan.counterpart.role === "lender" ? "borrower" : "lender";
  const back = viewerRole === "lender" ? { href: "/incoming", label: "Incoming requests" } : { href: "/requests", label: "My requests" };

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={back.href} className="mb-6 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft size={15} /> {back.label}
      </Link>

      <section className="tag">
        <div className="tag-body px-6 pb-6 pt-10 sm:px-8">
          <div className="flex flex-wrap items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-moss text-shop">
              <CategoryIcon category={loan.tool.category} size={24} strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="stamp text-ink-faint">
                {viewerRole === "lender" ? `Lending to ${loan.counterpart.name}` : `Borrowing from ${loan.counterpart.name}`}
              </p>
              <h1 className="mt-1 font-display text-3xl font-extrabold tracking-wide sm:text-4xl">
                {loan.tool.removed ? loan.tool.name : <Link href={`/tools/${loan.tool._id}`} className="hover:text-shop">{loan.tool.name}</Link>}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="stamp text-ink">{formatRange(loan.startDate, loan.endDate)}</span>
                <LoanStatusBadge status={loan.status} overdue={loan.overdue} startDate={loan.startDate} />
              </div>
            </div>
          </div>
          {loan.message && (
            <blockquote className="mt-5 border-l-2 border-line pl-3 text-sm italic text-ink-soft">“{loan.message}”</blockquote>
          )}
          {loan.decisionNote && (
            <p className="mt-3 text-sm text-ink-soft">
              <span className="font-semibold text-ink">Note:</span> {loan.decisionNote}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <AutomationLine automation={loan.automation} viewerRole={viewerRole} />
            <LoanActions loan={loan} size="md" />
          </div>
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-wide">Timeline</h2>
          <p className="text-xs text-ink-faint">Every change, notification and reminder for this loan.</p>
        </div>
        <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line">
          {timeline.map((item, i) => {
            const Icon = KIND_ICON[item.kind];
            return (
              <li key={`${item.at}-${i}`} className="relative flex gap-4">
                <span className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full border", TONE_DOT[item.tone])}>
                  <Icon size={14} />
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-semibold text-ink">{item.title}</p>
                    <time className="stamp text-[10px] text-ink-faint" dateTime={new Date(item.at).toISOString()} title={new Date(item.at).toLocaleString()}>
                      {timeAgo(item.at)}
                    </time>
                  </div>
                  {item.detail && <p className="mt-0.5 text-[13px] text-ink-soft">{item.detail}</p>}
                  {item.traceId && (
                    <p className="mt-1 font-mono text-[10px] text-ink-faint" title="Same reference as the email footer and the admin console">
                      ref {item.traceId.slice(0, 16)}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
