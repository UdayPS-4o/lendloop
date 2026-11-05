"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, BellRing, CircleDot, KeyRound, Lock, Send, Workflow } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AutomationLine } from "@/components/loans/AutomationLine";
import { LoanActions } from "@/components/loans/LoanActions";
import { LoanStatusBadge } from "@/components/loans/LoanStatusBadge";
import { ToolPhoto } from "@/components/tools/ToolPhoto";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { cn, formatRange, timeAgo } from "@/lib/utils";

const KIND_ICON = { status: CircleDot, automation: Workflow, reminder: BellRing } as const;
const TONE_DOT = {
  neutral: "bg-panel text-ink",
  ok: "bg-moss text-shop-deep",
  warn: "bg-tag text-ink",
  error: "bg-red text-white",
} as const;

export function LoanDetail({ loanId }: { loanId: Id<"loans"> }) {
  const data = useQuery(api.loans.get, { loanId });
  if (data === undefined) {
    return (
      <div className="grid gap-8 lg:grid-cols-[1fr_1.05fr]">
        <Skeleton className="h-80" />
        <Skeleton className="h-[28rem]" />
      </div>
    );
  }
  const { loan, timeline, pickupNote, thread } = data;
  const viewerRole = loan.counterpart.role === "lender" ? "borrower" : "lender";
  const first = loan.counterpart.name.split(" ")[0];
  const back = viewerRole === "lender" ? { href: "/incoming", label: "Lending" } : { href: "/requests", label: "Borrowing" };

  return (
    <>
      <Link href={back.href} className="mb-6 inline-flex items-center gap-1.5 bg-ink px-2 py-1 text-[13px] font-bold uppercase tracking-[0.05em] text-manila hover:text-tag">
        <ArrowLeft size={15} strokeWidth={2.5} /> {back.label}
      </Link>

      {/* Phones: slip, pickup, chat, timeline. Desktop: chat pinned on the right. */}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.05fr] lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          <section className="tag-wrap">
            <div className="tag">
              <div className="tag-body px-5 pb-6 pt-10 sm:px-7">
                <div className="flex items-start gap-4">
                  <ToolPhoto url={loan.tool.photoUrl} category={loan.tool.category} name={loan.tool.name} className="aspect-square w-20 shrink-0" iconSize={32} />
                  <div className="min-w-0 flex-1">
                    <p className="stamp text-ink-faint">{viewerRole === "lender" ? "You're lending to" : "You're borrowing from"}</p>
                    <Link href={`/neighbours/${loan.counterpart.id}`} className="text-[15px] font-bold underline decoration-2 underline-offset-4 hover:decoration-tag">
                      {loan.counterpart.name}
                    </Link>
                    <h1 className="mt-2 font-stencil text-[clamp(2rem,4.4vw,2.9rem)] font-black uppercase leading-[0.92]">
                      {loan.tool.removed ? loan.tool.name : <Link href={`/tools/${loan.tool._id}`} className="hover:underline">{loan.tool.name}</Link>}
                    </h1>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="stamp border-2 border-ink bg-panel px-2 py-0.5 text-ink">{formatRange(loan.startDate, loan.endDate)}</span>
                  <LoanStatusBadge status={loan.status} overdue={loan.overdue} startDate={loan.startDate} />
                  {loan.tool.removed && <span className="text-xs text-ink-faint">(listing removed)</span>}
                </div>
                {loan.message && (
                  <blockquote className="mt-4 border-l-4 border-ink/30 pl-3 text-[15px] italic text-ink-soft">
                    “{loan.message}”
                    <span className="mt-1 block text-xs not-italic text-ink-faint">— request note from {viewerRole === "lender" ? first : "you"}</span>
                  </blockquote>
                )}
                {loan.decisionNote && (
                  <p className="mt-3 text-[15px] text-ink-soft">
                    <b className="text-ink">Note:</b> {loan.decisionNote}
                  </p>
                )}
                <div className="mt-5 space-y-3 border-t-2 border-dashed border-ink/30 pt-4">
                  <AutomationLine automation={loan.automation} viewerRole={viewerRole} />
                  <LoanActions loan={loan} size="md" />
                </div>
              </div>
            </div>
          </section>

          <PickupCard note={pickupNote} viewerRole={viewerRole} status={loan.status} lender={first} />
        </div>

        <div className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {thread.canRead ? (
            <Thread loanId={loanId} canSend={thread.canSend} counterpart={first} status={loan.status} />
          ) : (
            <div className="sheet p-5">
              <p className="stamp flex items-center gap-1.5 text-ink-faint">
                <Lock size={13} /> Private
              </p>
              <p className="mt-2 text-[15px]">Messages on a loan are only visible to the borrower and the lender.</p>
            </div>
          )}
        </div>

        <div className="lg:col-start-1 lg:row-start-2">
          <Timeline items={timeline} />
        </div>
      </div>
    </>
  );
}

function PickupCard({ note, viewerRole, status, lender }: { note: string | null; viewerRole: "lender" | "borrower"; status: string; lender: string }) {
  if (viewerRole === "borrower" && status !== "approved") return null;
  return (
    <section className="sheet p-5">
      <h2 className="stamp flex items-center gap-1.5 text-ink-faint">
        <KeyRound size={13} /> Pickup details
      </h2>
      {note ? (
        <p className="mt-2 whitespace-pre-line text-[16px] font-medium">{note}</p>
      ) : viewerRole === "lender" ? (
        <p className="mt-2 text-[15px]">
          You haven&apos;t added any. <Link href="/listings" className="font-bold underline decoration-2 underline-offset-4">Add them under My tools</Link> or agree here in the chat.
        </p>
      ) : (
        <p className="mt-2 text-[15px]">{lender} hasn&apos;t added any — ask in the chat where and when to collect.</p>
      )}
      <p className="mt-3 text-xs text-ink-faint">
        {viewerRole === "lender" ? "Your approved borrower sees this. Nobody else does." : "Only you and the lender can see this."}
      </p>
    </section>
  );
}

function Timeline({ items }: { items: { at: number; kind: keyof typeof KIND_ICON; title: string; detail: string | null; tone: keyof typeof TONE_DOT; traceId: string | null }[] }) {
  return (
    <section className="sheet p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.03em]">Timeline</h2>
        <p className="text-xs font-medium text-ink-faint">Every change, email and reminder on this loan.</p>
      </div>
      <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-0.5 before:bg-ink">
        {items.map((item, i) => {
          const Icon = KIND_ICON[item.kind];
          return (
            <li key={`${item.at}-${i}`} className="relative flex gap-3">
              <span className={cn("relative z-10 grid size-7 shrink-0 place-items-center border-2 border-ink", TONE_DOT[item.tone])}>
                <Icon size={13} strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-[15px] font-bold text-ink">{item.title}</p>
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
  );
}

/**
 * The loan's private chat. Opening it marks the other person's messages as
 * read (which clears the nav badge and shows them a "Seen" marker).
 */
function Thread({ loanId, canSend, counterpart, status }: { loanId: Id<"loans">; canSend: boolean; counterpart: string; status: string }) {
  const data = useQuery(api.messages.list, { loanId });
  const send = useMutation(api.messages.send);
  const markRead = useMutation(api.messages.markRead);
  const { run, pending } = useRunner();
  const [body, setBody] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;
  const lastAt = data?.messages.at(-1)?.at;

  useEffect(() => {
    if (lastAt === undefined) return;
    markRead({ loanId }).catch(() => {});
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [lastAt, loanId, markRead]);

  async function submit() {
    const text = body.trim();
    if (!text) return;
    const id = await run("send", () => send({ loanId, body: text }));
    if (id) setBody("");
  }

  const lastMine = data?.messages.findLast((m) => m.mine);
  const seen = !!lastMine && !!data?.otherReadAt && data.otherReadAt >= lastMine.at;

  return (
    <section className="sheet flex flex-col overflow-hidden">
      <div className="plank flex items-center justify-between gap-3 px-5 py-3">
        <h2 className="font-stencil text-2xl font-black uppercase text-tag">Chat with {counterpart}</h2>
        <span className="stamp inline-flex items-center gap-1 text-[10px] text-manila">
          <Lock size={11} /> Just you two
        </span>
      </div>

      <div ref={scroller} className="max-h-[26rem] min-h-56 flex-1 space-y-3 overflow-y-auto bg-manila p-4" aria-live="polite">
        {data === undefined ? (
          <Skeleton className="h-24" />
        ) : count === 0 ? (
          <div className="py-8 text-center">
            <p className="font-display text-xl font-extrabold uppercase">No messages yet</p>
            <p className="mx-auto mt-1 max-w-xs text-[14px] text-ink-soft">
              {canSend ? "Sort out pickup, timing or anything else about this loan here." : "Nothing was said on this loan."}
            </p>
          </div>
        ) : (
          data.messages.map((m) => (
            <div key={m._id} className={cn("flex flex-col", m.mine ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[85%] whitespace-pre-line break-words border-2 border-ink px-3 py-2 text-[15px] shadow-[var(--shadow-hard-sm)]",
                  m.mine ? "bg-tag" : "bg-panel",
                )}
              >
                {m.body}
              </div>
              <p className="stamp mt-1 text-[10px] text-ink-faint">
                {m.mine ? "You" : m.author} · <time dateTime={new Date(m.at).toISOString()} title={new Date(m.at).toLocaleString()}>{timeAgo(m.at)}</time>
                {m._id === lastMine?._id && seen && <> · Seen</>}
              </p>
            </div>
          ))
        )}
      </div>

      {canSend ? (
        <form
          className="border-t-[2.5px] border-ink bg-panel p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="thread-body" className="sr-only">
            Message {counterpart}
          </label>
          <textarea
            id="thread-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            maxLength={LIMITS.threadMessage.max}
            rows={2}
            placeholder={`Message ${counterpart}…`}
            className="block w-full resize-none border-2 border-ink bg-white px-3 py-2 text-[15px] text-ink placeholder:text-ink-faint focus:outline-none focus:shadow-[0_0_0_4px_var(--color-tag)]"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-xs text-ink-faint">
              Enter to send · {counterpart} gets an email nudge, never the text.
            </p>
            <Button type="submit" size="sm" disabled={!body.trim()} loading={pending === "send"}>
              <Send size={14} strokeWidth={2.5} /> Send
            </Button>
          </div>
        </form>
      ) : (
        <p className="border-t-[2.5px] border-ink bg-panel px-4 py-3 text-[14px] font-medium text-ink-soft">
          This loan is {status}, so the chat is closed. It&apos;s deleted six months after the loan ends.
        </p>
      )}
    </section>
  );
}
