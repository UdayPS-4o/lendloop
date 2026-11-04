"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CalendarRange, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { type DateRange, DayPicker } from "react-day-picker";
import { AvailabilityLine } from "@/components/tools/Availability";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { LoanStatusBadge } from "@/components/loans/LoanStatusBadge";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS, LIMITS, type LoanStatus } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { cn, formatDay, formatRange, fromIsoDate, toIsoDate } from "@/lib/utils";

/** The server's calendar is UTC; the picker must agree on what "today" is. */
function utcTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

function dayCount(range: DateRange | undefined) {
  if (!range?.from || !range.to) return 0;
  return Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000) + 1;
}

export function ToolDetail({ toolId }: { toolId: Id<"tools"> }) {
  const tool = useQuery(api.tools.get, { toolId });

  if (tool === undefined) {
    return (
      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <Skeleton className="h-96" />
        <Skeleton className="h-[28rem]" />
      </div>
    );
  }

  return (
    <>
      <Link href="/board" className="mb-6 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft size={15} /> Back to the board
      </Link>
      <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr]">
        <section className="space-y-6">
          <article className="tag">
            <div className="tag-body px-6 pb-7 pt-10 sm:px-8">
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-12 place-items-center rounded-xl bg-moss text-shop">
                  <CategoryIcon category={tool.category} size={24} strokeWidth={1.75} />
                </span>
                <div>
                  <p className="stamp text-ink-faint">
                    {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                  </p>
                  <AvailabilityLine availability={tool.availability} isMine={tool.isMine} className="mt-1" />
                </div>
              </div>
              <h1 className="mt-5 font-display text-4xl font-extrabold leading-[0.95] tracking-wide sm:text-5xl">{tool.name}</h1>
              <p className="mt-4 max-w-prose whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{tool.description}</p>
              <div className="mt-6 flex items-center gap-2 border-t border-line pt-4 text-sm">
                <span className="text-ink-faint">Lent by</span>
                <span className="font-semibold">{tool.isMine ? "you" : tool.lender.name}</span>
                {tool.lender.trusted && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-moss px-1.5 py-0.5 text-[11px] font-semibold text-shop-deep">
                    <ShieldCheck size={12} /> Trusted lender
                  </span>
                )}
              </div>
            </div>
          </article>

          <div className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="stamp text-ink-faint">Already booked</h2>
            {tool.bookedRanges.length === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">No bookings yet — every date is open.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {tool.bookedRanges.map((r) => (
                  <li key={`${r.startDate}-${r.endDate}`} className="stamp rounded border border-dashed border-hole px-2 py-1 text-ink-soft">
                    {formatRange(r.startDate, r.endDate)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {tool.myOpenRequests.length > 0 && (
            <div className="rounded-2xl border border-line bg-panel p-5">
              <h2 className="stamp text-ink-faint">Your requests for this tool</h2>
              <ul className="mt-3 divide-y divide-line">
                {tool.myOpenRequests.map((r) => (
                  <li key={r._id}>
                    <Link href={`/loans/${r._id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-shop">
                      <span>{formatRange(r.startDate, r.endDate)}</span>
                      <LoanStatusBadge status={r.status as LoanStatus} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-24">
          {tool.isMine ? (
            <OwnerPanel />
          ) : (
            <RequestPanel toolId={tool._id} lenderName={tool.lender.name} booked={tool.bookedRanges} />
          )}
        </aside>
      </div>
    </>
  );
}

function OwnerPanel() {
  return (
    <div className="rounded-2xl border border-line bg-panel p-6">
      <p className="stamp text-ink-faint">Your listing</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-wide">This one&apos;s yours</h2>
      <p className="mt-2 text-sm text-ink-soft">
        Neighbours see it on the board. Approve requests from your incoming list; edit or retire it from your listings.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/incoming">
          <Button>Incoming requests</Button>
        </Link>
        <Link href="/listings">
          <Button variant="secondary">Edit listing</Button>
        </Link>
      </div>
    </div>
  );
}

function RequestPanel({
  toolId,
  lenderName,
  booked,
}: {
  toolId: Id<"tools">;
  lenderName: string;
  booked: { startDate: string; endDate: string }[];
}) {
  const request = useMutation(api.loans.request);
  const { run, pending } = useRunner();
  const [range, setRange] = useState<DateRange | undefined>();
  const [message, setMessage] = useState("");

  const today = useMemo(() => fromIsoDate(utcTodayIso()), []);
  const lastBookable = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + LIMITS.maxAdvanceDays);
    return d;
  }, [today]);
  const bookedMatchers = useMemo(() => booked.map((r) => ({ from: fromIsoDate(r.startDate), to: fromIsoDate(r.endDate) })), [booked]);

  const days = dayCount(range);
  const tooLong = days > LIMITS.maxLoanDays;
  const complete = !!range?.from && !!range?.to;
  const tooLongMessage = `Loans can be at most ${LIMITS.maxLoanDays} days — pick a shorter range.`;

  async function submit() {
    if (!range?.from || !range.to || tooLong) return;
    const id = await run(
      "request",
      () => request({ toolId, startDate: toIsoDate(range.from!), endDate: toIsoDate(range.to!), message: message.trim() || undefined }),
      `Request sent — ${lenderName.split(" ")[0]} will get a note.`,
    );
    if (id) {
      setRange(undefined);
      setMessage("");
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-panel">
      <div className="flex items-center gap-2 border-b border-line px-5 py-4">
        <CalendarRange size={18} className="text-shop" />
        <h2 className="font-display text-xl font-bold tracking-wide">Request to borrow</h2>
      </div>
      <div className="flex flex-col items-center px-3 pt-3 sm:px-5">
        <DayPicker
          mode="range"
          selected={range}
          onSelect={setRange}
          excludeDisabled
          resetOnSelect
          weekStartsOn={1}
          startMonth={today}
          endMonth={lastBookable}
          disabled={[{ before: today }, { after: lastBookable }, ...bookedMatchers]}
          modifiers={{ booked: bookedMatchers }}
          modifiersClassNames={{ booked: "booked" }}
        />
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-1 pb-3 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5">
            <span className="booked-swatch size-3 rounded-sm" aria-hidden /> Booked
          </span>
          <span>Up to {LIMITS.maxLoanDays} days, booked at most {LIMITS.maxAdvanceDays} days ahead.</span>
        </div>
      </div>
      <div className="space-y-4 border-t border-line px-5 py-5">
        <div
          className={cn(
            "rounded-lg px-3 py-2.5 text-sm",
            !range?.from ? "bg-board text-ink-faint" : tooLong ? "bg-brick-soft text-brick" : "bg-moss text-shop-deep",
          )}
          aria-live="polite"
        >
          {!range?.from
            ? "Pick a start and end day on the calendar."
            : !range.to
              ? `From ${formatDay(toIsoDate(range.from))} — now pick the return day.`
              : tooLong
                ? tooLongMessage
                : `${formatRange(toIsoDate(range.from), toIsoDate(range.to))} · ${days} ${days === 1 ? "day" : "days"}`}
        </div>
        <Field
          label="Note for the lender"
          htmlFor="loan-message"
          hint={`Optional. Only ${lenderName.split(" ")[0]} sees this — it's never put in an email. ${message.length}/${LIMITS.loanMessage.max}`}
        >
          <Textarea
            id="loan-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={LIMITS.loanMessage.max}
            placeholder="What it's for, when you'd pick it up…"
            className="min-h-20"
          />
        </Field>
        <Button className="w-full" onClick={submit} disabled={!complete || tooLong} loading={pending === "request"}>
          Send request
        </Button>
      </div>
    </div>
  );
}
