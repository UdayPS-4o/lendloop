"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CalendarRange, Flag, KeyRound, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { type DateRange, DayPicker } from "react-day-picker";
import { LoanStatusBadge } from "@/components/loans/LoanStatusBadge";
import { ReportDialog } from "@/components/reports/ReportDialog";
import { AvailabilityLine, OutStamp } from "@/components/tools/Availability";
import { ToolPhoto } from "@/components/tools/ToolPhoto";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS, LIMITS, type LoanStatus } from "@/convex/lib/domain";
import { communityToday, useCommunity } from "@/lib/community";
import { useRunner } from "@/lib/useAction";
import { cn, formatDay, formatRange, fromIsoDate, toIsoDate } from "@/lib/utils";

function dayCount(range: DateRange | undefined) {
  if (!range?.from || !range.to) return 0;
  return Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000) + 1;
}

export function ToolDetail({ toolId }: { toolId: Id<"tools"> }) {
  const tool = useQuery(api.tools.get, { toolId });
  const [reporting, setReporting] = useState(false);

  if (tool === undefined) {
    return (
      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <Skeleton className="h-[34rem]" />
        <Skeleton className="h-[30rem]" />
      </div>
    );
  }

  return (
    <>
      <Link href="/board" className="mb-6 inline-flex items-center gap-1.5 bg-ink px-2 py-1 text-[13px] font-bold uppercase tracking-[0.05em] text-manila hover:text-tag">
        <ArrowLeft size={15} strokeWidth={2.5} /> The board
      </Link>
      <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr]">
        <section className="space-y-6">
          <article className="tag-wrap">
            <div className="tag">
              <div className="tag-body px-5 pb-6 pt-10 sm:px-7">
                <div className="relative">
                  <ToolPhoto url={tool.photoUrl} category={tool.category} name={tool.name} className="aspect-[16/10]" iconSize={88} />
                  <OutStamp availability={tool.availability} className="text-3xl" />
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <Badge tone="ink">{CATEGORY_LABELS[tool.category]}</Badge>
                  <Badge>{CONDITION_LABELS[tool.condition]}</Badge>
                  <AvailabilityLine availability={tool.availability} isMine={tool.isMine} className="ml-1" />
                </div>
                <h1 className="mt-3 font-stencil text-[clamp(2.4rem,5vw,3.6rem)] font-black uppercase leading-[0.92]">{tool.name}</h1>
                <p className="mt-4 max-w-prose whitespace-pre-line text-[16px] leading-relaxed text-ink">{tool.description}</p>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t-2 border-dashed border-ink/30 pt-4 text-[15px]">
                  <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-ink-faint">Lent by</span>
                    {tool.isMine ? (
                      <b>you</b>
                    ) : (
                      <Link href={`/neighbours/${tool.lender.id}`} className="font-bold underline decoration-2 underline-offset-4 hover:decoration-tag">
                        {tool.lender.name}
                      </Link>
                    )}
                    {tool.lender.trusted && (
                      <Badge tone="green">
                        <ShieldCheck size={12} /> Trusted lender
                      </Badge>
                    )}
                    {tool.lender.area && <span className="text-ink-faint">· {tool.lender.area}</span>}
                  </span>
                  {!tool.isMine && (
                    <button onClick={() => setReporting(true)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-faint hover:text-brick">
                      <Flag size={13} /> Report
                    </button>
                  )}
                </div>
              </div>
            </div>
          </article>

          <div className="sheet p-5">
            <h2 className="stamp text-ink-faint">Already booked</h2>
            {tool.bookedRanges.length === 0 ? (
              <p className="mt-2 text-[15px]">No bookings — every date is open.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {tool.bookedRanges.map((r) => (
                  <li key={`${r.startDate}-${r.endDate}`} className="booked-swatch stamp px-2 py-1 text-ink">
                    {formatRange(r.startDate, r.endDate)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {tool.myOpenRequests.length > 0 && (
            <div className="sheet p-5">
              <h2 className="stamp text-ink-faint">Your requests for this tool</h2>
              <ul className="mt-2 divide-y-2 divide-dashed divide-ink/20">
                {tool.myOpenRequests.map((r) => (
                  <li key={r._id}>
                    <Link href={`/loans/${r._id}`} className="flex items-center justify-between gap-3 py-2.5 text-[15px] font-semibold hover:underline">
                      <span>{formatRange(r.startDate, r.endDate)}</span>
                      <LoanStatusBadge status={r.status as LoanStatus} startDate={r.startDate} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside className="lg:sticky lg:top-24">
          {tool.isMine ? <OwnerPanel pickupNote={tool.pickupNote} /> : <RequestPanel toolId={tool._id} lenderName={tool.lender.name} booked={tool.bookedRanges} />}
        </aside>
      </div>
      {!tool.isMine && <ReportDialog open={reporting} onClose={() => setReporting(false)} target={{ toolId: tool._id }} label={`the ${tool.name}`} />}
    </>
  );
}

function OwnerPanel({ pickupNote }: { pickupNote: string | null }) {
  return (
    <div className="sheet overflow-hidden">
      <div className="plank px-5 py-3">
        <h2 className="font-stencil text-2xl font-black uppercase text-tag">This one&apos;s yours</h2>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-[15px]">Neighbours see it on the board. Say yes or no to requests under Lending; edit the details from My tools.</p>
        <div className="border-2 border-ink bg-manila p-3">
          <p className="stamp flex items-center gap-1.5 text-ink-faint">
            <KeyRound size={13} /> Pickup details
          </p>
          <p className="mt-1 whitespace-pre-line text-[15px]">
            {pickupNote ?? <span className="text-ink-faint">None yet. Add where and when to collect — only a borrower you&apos;ve approved sees it.</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/incoming" className={buttonClass("primary")}>
            Requests for my tools
          </Link>
          <Link href="/listings" className={buttonClass("secondary")}>
            Edit listing
          </Link>
        </div>
      </div>
    </div>
  );
}

function RequestPanel({ toolId, lenderName, booked }: { toolId: Id<"tools">; lenderName: string; booked: { startDate: string; endDate: string }[] }) {
  const request = useMutation(api.loans.request);
  const community = useCommunity();
  const { run, pending } = useRunner();
  const [range, setRange] = useState<DateRange | undefined>();
  const [message, setMessage] = useState("");
  const first = lenderName.split(" ")[0];

  // "Today" on the community's clock, so the calendar and the server agree.
  const todayIso = communityToday(community?.timeZone);
  const today = useMemo(() => fromIsoDate(todayIso), [todayIso]);
  const lastBookable = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + LIMITS.maxAdvanceDays);
    return d;
  }, [today]);
  const bookedMatchers = useMemo(() => booked.map((r) => ({ from: fromIsoDate(r.startDate), to: fromIsoDate(r.endDate) })), [booked]);

  const days = dayCount(range);
  const tooLong = days > LIMITS.maxLoanDays;
  const complete = !!range?.from && !!range?.to;

  async function submit() {
    if (!range?.from || !range.to || tooLong) return;
    const id = await run(
      "request",
      () => request({ toolId, startDate: toIsoDate(range.from!), endDate: toIsoDate(range.to!), message: message.trim() || undefined }),
      `Request sent — ${first} gets a note.`,
    );
    if (id) {
      setRange(undefined);
      setMessage("");
    }
  }

  return (
    <div className="sheet overflow-hidden">
      <div className="plank flex items-center gap-2 px-5 py-3">
        <CalendarRange size={20} className="text-tag" />
        <h2 className="font-stencil text-2xl font-black uppercase text-tag">Borrow it</h2>
      </div>
      <div className="flex flex-col items-center px-2 pt-3 sm:px-4">
        <DayPicker
          mode="range"
          selected={range}
          onSelect={setRange}
          excludeDisabled
          resetOnSelect
          weekStartsOn={1}
          today={today}
          startMonth={today}
          endMonth={lastBookable}
          disabled={[{ before: today }, { after: lastBookable }, ...bookedMatchers]}
          modifiers={{ booked: bookedMatchers }}
          modifiersClassNames={{ booked: "booked" }}
        />
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-2 pb-3 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="booked-swatch size-3.5" aria-hidden /> Booked
          </span>
          <span>
            Up to {LIMITS.maxLoanDays} days, up to {LIMITS.maxAdvanceDays} days ahead.
          </span>
        </div>
      </div>
      <div className="space-y-4 border-t-[2.5px] border-ink px-5 py-5">
        <div
          className={cn(
            "border-2 border-ink px-3 py-2.5 text-[15px] font-bold",
            !range?.from ? "bg-manila text-ink-soft" : tooLong ? "bg-red text-white" : "bg-tag text-ink",
          )}
          aria-live="polite"
        >
          {!range?.from
            ? "Pick a start and an end day."
            : !range.to
              ? `From ${formatDay(toIsoDate(range.from))} — now pick the return day.`
              : tooLong
                ? `Loans can be at most ${LIMITS.maxLoanDays} days — pick a shorter range.`
                : `${formatRange(toIsoDate(range.from), toIsoDate(range.to))} · ${days} ${days === 1 ? "day" : "days"}`}
        </div>
        <Field label={`Note for ${first}`} htmlFor="loan-message" hint={`Optional. Only ${first} sees it — never emailed. ${message.length}/${LIMITS.loanMessage.max}`}>
          <Textarea
            id="loan-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={LIMITS.loanMessage.max}
            placeholder="What it's for, when you'd pick it up…"
            className="min-h-20"
          />
        </Field>
        <Button size="lg" className="w-full" onClick={submit} disabled={!complete || tooLong} loading={pending === "request"}>
          Send request
        </Button>
      </div>
    </div>
  );
}
