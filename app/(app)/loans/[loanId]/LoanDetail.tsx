"use client";

import type { OptimisticLocalStore } from "convex/browser";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, BellRing, ChevronDown, CircleDot, KeyRound, Lock, Send, Workflow } from "lucide-react";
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
  warn: "bg-loan text-loan-ink",
  error: "bg-brick-soft text-brick",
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
  // An admin following a link from Automation: they may see the loan, but they aren't in it.
  const observer = !thread.canRead;
  const back = observer ? { href: "/admin", label: "Automation" } : viewerRole === "lender" ? { href: "/incoming", label: "Incoming requests" } : { href: "/requests", label: "My requests" };

  return (
    <>
      <Link href={back.href} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-faint no-underline hover:text-ink">
        <ArrowLeft size={15} strokeWidth={2.5} /> {back.label}
      </Link>

      {/* Phones: slip, pickup, chat, timeline. Desktop: chat pinned on the right. */}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.05fr] lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <div className="space-y-6 lg:col-start-1 lg:row-start-1">
          <section className="tag-wrap">
            <div className="tag">
              <div className="tag-body px-5 pb-6 pt-5 sm:px-7">
                <div className="flex items-start gap-4">
                  <ToolPhoto url={loan.tool.photoUrl} category={loan.tool.category} name={loan.tool.name} className="aspect-square w-20 shrink-0" iconSize={32} />
                  <div className="min-w-0 flex-1">
                    <p className="stamp text-ink-faint">{observer ? "Lent by" : viewerRole === "lender" ? "You're lending to" : "You're borrowing from"}</p>
                    <Link href={`/neighbours/${loan.counterpart.id}`} className="text-[15px] font-semibold underline decoration-2 underline-offset-4 hover:decoration-tag">
                      {loan.counterpart.name}
                    </Link>
                    <h1 className="mt-2 text-[clamp(2rem,4.4vw,2.9rem)] font-semibold leading-[0.92]">
                      {loan.tool.removed ? loan.tool.name : <Link href={`/tools/${loan.tool._id}`} className="hover:underline">{loan.tool.name}</Link>}
                    </h1>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="stamp rounded-xl border border-line bg-panel px-2 py-0.5 text-ink">{formatRange(loan.startDate, loan.endDate)}</span>
                  <LoanStatusBadge status={loan.status} overdue={loan.overdue} startDate={loan.startDate} />
                  {loan.tool.removed && <span className="text-xs text-ink-faint">(listing removed)</span>}
                </div>
                {loan.message && (
                  <blockquote className="mt-4 border-l border-line pl-3 text-[15px] italic text-ink-soft">
                    “{loan.message}”
                    <span className="mt-1 block text-xs not-italic text-ink-faint">— request note from {viewerRole === "lender" ? first : "you"}</span>
                  </blockquote>
                )}
                {loan.decisionNote && (
                  <p className="mt-3 text-[15px] text-ink-soft">
                    <b className="text-ink">Note:</b> {loan.decisionNote}
                  </p>
                )}
                <div className="mt-5 space-y-3 border-t border-dashed border-line pt-4">
                  <AutomationLine automation={loan.automation} viewerRole={observer ? "observer" : viewerRole} />
                  <LoanActions loan={loan} size="md" />
                </div>
              </div>
            </div>
          </section>

          {!observer && <PickupCard note={pickupNote} viewerRole={viewerRole} status={loan.status} lender={first} />}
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
          You haven&apos;t added any. <Link href="/listings" className="font-semibold underline decoration-2 underline-offset-4">Add them under My listings</Link> or agree here in the chat.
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
        <h2 className=" text-2xl font-semibold">Timeline</h2>
        <p className="text-xs font-medium text-ink-faint">Every change, email and reminder on this loan.</p>
      </div>
      <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-hole">
        {items.map((item, i) => {
          const Icon = KIND_ICON[item.kind];
          return (
            <li key={`${item.at}-${i}`} className="relative flex gap-3">
              <span className={cn("relative z-10 grid size-7 shrink-0 place-items-center rounded-xl border border-line", TONE_DOT[item.tone])}>
                <Icon size={13} strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-[15px] font-semibold text-ink">{item.title}</p>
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

const GROUP_GAP_MS = 5 * 60_000;
const NEAR_BOTTOM_PX = 80;
const MAX_INPUT_PX = 160;
const PENDING_PREFIX = "pending-";

const draftKey = (loanId: string) => `lendloop:draft:${loanId}`;
function readDraft(loanId: string) {
  try {
    return sessionStorage.getItem(draftKey(loanId)) ?? "";
  } catch {
    return "";
  }
}
function writeDraft(loanId: string, text: string) {
  try {
    if (text) sessionStorage.setItem(draftKey(loanId), text);
    else sessionStorage.removeItem(draftKey(loanId));
  } catch {
    /* private mode or blocked storage: the draft just isn't remembered */
  }
}

/** Add the message to the thread straight away; the server's copy replaces it a moment later. */
function showPending(store: OptimisticLocalStore, args: { loanId: Id<"loans">; body: string }) {
  const current = store.getQuery(api.messages.list, { loanId: args.loanId });
  if (!current) return;
  // Convex re-runs this for every message still in flight each time server data lands, so the
  // id must differ between them and survive a re-run: its place in the thread does, the clock doesn't.
  const id = `${PENDING_PREFIX}${current.messages.length}` as Id<"loanMessages">;
  store.setQuery(
    api.messages.list,
    { loanId: args.loanId },
    {
      ...current,
      messages: [...current.messages, { _id: id, at: Date.now(), body: args.body.trim(), mine: true, author: "You" }],
    },
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function dayLabel(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/**
 * The loan's private chat. Opening it marks the other person's messages as
 * read (which clears the nav badge and shows them a "Seen" marker), but only
 * while the tab is actually visible.
 *
 * Sending is optimistic: your message appears at once, dimmed and marked
 * "Sending…", and the box is cleared. If the server refuses it, the text goes
 * back into the box so nothing you typed is lost.
 */
function Thread({ loanId, canSend, counterpart, status }: { loanId: Id<"loans">; canSend: boolean; counterpart: string; status: string }) {
  const data = useQuery(api.messages.list, { loanId });
  const send = useMutation(api.messages.send).withOptimisticUpdate(showPending);
  const markRead = useMutation(api.messages.markRead);
  const { run } = useRunner();
  const [body, setBody] = useState(() => readDraft(loanId));
  const [nearBottom, setNearBottom] = useState(true);
  const [finePointer] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const latest = useRef(body);

  const messages = data?.messages;
  const last = messages?.at(-1);
  const lastId = last?._id;
  const lastIsMine = last?.mine ?? false;
  const lastAt = last?.at;

  // Read receipts: only when someone is looking, and again when they come back to the tab.
  useEffect(() => {
    if (lastAt === undefined) return;
    const mark = () => {
      if (document.visibilityState === "visible") markRead({ loanId }).catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [lastAt, loanId, markRead]);

  // Follow new messages, but never yank the page away from someone reading history.
  useEffect(() => {
    const el = scroller.current;
    if (!el || lastId === undefined) return;
    if (stick.current || lastIsMine) el.scrollTo({ top: el.scrollHeight });
  }, [lastId, lastIsMine]);

  // Grow the box with the text, up to a few lines.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    // scrollHeight leaves out the border; without it the box is 2px short and always shows a scrollbar.
    const full = el.scrollHeight + el.offsetHeight - el.clientHeight;
    el.style.height = `${Math.min(full, MAX_INPUT_PX)}px`;
    el.style.overflowY = full > MAX_INPUT_PX ? "auto" : "hidden";
  }, [body]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    stick.current = near;
    setNearBottom((prev) => (prev === near ? prev : near));
  }

  function jumpToLatest() {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }

  function change(text: string) {
    latest.current = text;
    setBody(text);
    writeDraft(loanId, text);
  }

  async function submit() {
    const text = body.trim();
    if (!text) return;
    stick.current = true;
    change("");
    input.current?.focus();
    const id = await run("send", () => send({ loanId, body: text }));
    // Rejected (rate limit, loan closed…): put it back, above anything they've typed since. The draft
    // is saved too, so it's still there if they had already left the page.
    if (!id) change(latest.current ? `${text}\n${latest.current}` : text);
  }

  const lastMine = messages?.findLast((m) => m.mine && !m._id.startsWith(PENDING_PREFIX));
  const seen = !!lastMine && !!data?.otherReadAt && data.otherReadAt >= lastMine.at;
  const max = LIMITS.threadMessage.max;
  const nearLimit = body.length >= max * 0.8;

  return (
    <section className="sheet flex flex-col overflow-hidden">
      <div className="plank flex items-center justify-between gap-3 px-5 py-3">
        <h2 className=" text-lg font-semibold">Chat with {counterpart}</h2>
        <span className="stamp inline-flex items-center gap-1 text-[10px] text-ink-faint">
          <Lock size={11} /> Just you two
        </span>
      </div>

      <div className="relative">
        <div
          ref={scroller}
          onScroll={onScroll}
          className="max-h-[26rem] min-h-56 space-y-0.5 overflow-y-auto overscroll-contain bg-manila p-4"
          role="log"
          aria-live="polite"
          aria-label={`Messages with ${counterpart}`}
        >
          {messages === undefined ? (
            <Skeleton className="h-24" />
          ) : messages.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-lg font-semibold">No messages yet</p>
              <p className="mx-auto mt-1 max-w-xs text-[14px] text-ink-soft">
                {canSend ? "Sort out pickup, timing or anything else about this loan here." : "Nothing was said on this loan."}
              </p>
            </div>
          ) : (
            <>
              {data?.hasMore && <p className="pb-2 text-center text-xs text-ink-faint">Showing the latest {messages.length} messages.</p>}
              {messages.map((m, i) => {
                const prev = messages[i - 1];
                const next = messages[i + 1];
                const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
                const startsRun = newDay || prev.mine !== m.mine || m.at - prev.at > GROUP_GAP_MS;
                const endsRun =
                  !next || next.mine !== m.mine || next.at - m.at > GROUP_GAP_MS || new Date(next.at).toDateString() !== new Date(m.at).toDateString();
                const sending = m._id.startsWith(PENDING_PREFIX);
                return (
                  <div key={m._id}>
                    {newDay && (
                      <div className="flex items-center gap-3 py-3" role="separator" aria-label={dayLabel(m.at)}>
                        <span className="h-px flex-1 bg-line" />
                        <span className="stamp text-[10px] text-ink-faint">{dayLabel(m.at)}</span>
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    )}
                    <div className={cn("flex flex-col", m.mine ? "items-end" : "items-start", startsRun && !newDay && "mt-3")}>
                      <div
                        className={cn(
                          "max-w-[85%] whitespace-pre-line wrap-anywhere rounded-xl border border-line px-3 py-2 text-[15px] shadow-[var(--shadow-hard-sm)] transition-opacity",
                          m.mine ? "bg-tag" : "bg-panel",
                          sending && "opacity-60",
                        )}
                      >
                        {m.body}
                      </div>
                      {endsRun && (
                        <p className="stamp mt-1 text-[10px] text-ink-faint">
                          {m.mine ? "You" : m.author} ·{" "}
                          {sending ? (
                            "Sending…"
                          ) : (
                            <time dateTime={new Date(m.at).toISOString()} title={new Date(m.at).toLocaleString()}>
                              {clock(m.at)}
                            </time>
                          )}
                          {m._id === lastMine?._id && seen && <> · Seen</>}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
        {!nearBottom && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-semibold text-ink shadow-[var(--shadow-hard-sm)] hover:bg-manila"
          >
            <ChevronDown size={14} strokeWidth={2.5} /> Latest messages
          </button>
        )}
      </div>

      {canSend ? (
        <form
          className="border-t border-line bg-panel p-3"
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
            ref={input}
            value={body}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              // On a phone, Enter is a new line; the Send button sends. On a keyboard, Enter sends.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && finePointer) {
                e.preventDefault();
                void submit();
              }
            }}
            maxLength={max}
            rows={1}
            enterKeyHint={finePointer ? "send" : "enter"}
            placeholder={`Message ${counterpart}…`}
            // 16px on phones: anything smaller makes iOS zoom the page when the box is focused.
            className="block w-full resize-none rounded-xl border border-line bg-white px-3 py-2 text-base text-ink placeholder:text-ink-faint focus:outline-none focus:shadow-[0_0_0_4px_var(--color-tag)] sm:text-[15px]"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className={cn("text-xs", nearLimit ? (body.length >= max * 0.95 ? "font-semibold text-brick" : "text-ink-soft") : "text-ink-faint")}>
              {nearLimit ? `${body.length}/${max}` : `${finePointer ? "Enter to send, Shift+Enter for a new line" : "Tap Send"} · ${counterpart} gets an email nudge, never the text.`}
            </p>
            <Button type="submit" size="sm" disabled={!body.trim()}>
              <Send size={14} strokeWidth={2.5} /> Send
            </Button>
          </div>
        </form>
      ) : (
        <p className="border-t border-line bg-panel px-4 py-3 text-[14px] font-medium text-ink-soft">
          This loan is {status}, so the chat is closed. It&apos;s deleted six months after the loan ends.
        </p>
      )}
    </section>
  );
}
