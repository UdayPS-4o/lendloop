"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FlaskConical,
  KeyRound,
  Play,
  RotateCcw,
  ShieldAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useRunner } from "@/lib/useAction";
import { useNow } from "@/lib/useNow";
import { cn, timeAgo, timeUntil } from "@/lib/utils";

type Overview = FunctionReturnType<typeof api.ops.overview>;
type Delivery = Overview["recent"][number];

const ALERT_LABEL: Record<string, string> = {
  outbox_dead_letter: "Notifications dead-lettered",
  reminder_workflow_silent: "Reminder workflow hasn't reported in",
  reminder_lease_expired: "Reminder claimed but never settled",
  missing_receipts: "n8n accepted events but sent no receipts",
  signature_failures: "Spike in rejected signatures",
  workflow_failure: "An n8n workflow failed",
};

const SECURITY_LABEL: Record<string, string> = {
  missing: "No signature",
  malformed: "Malformed header",
  unknown_key: "Unknown key id",
  stale: "Outside ±5 min window",
  bad_signature: "Bad MAC",
};

const EVENT_LABEL: Record<string, string> = {
  "loan.requested": "Request",
  "loan.approved": "Approval",
  "loan.declined": "Decline",
  "loan.cancelled": "Cancellation",
  "loan.returned": "Return",
  "loan.message": "Chat message",
  "member.requested": "Join request",
  "member.approved": "Welcome",
};

export function ControlRoom() {
  const data = useQuery(api.ops.overview);
  const now = useNow();
  if (data === undefined) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14" />
        <Skeleton className="h-48" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <Header data={data} now={now} />
      <Alerts alerts={data.alerts} />
      <SignalPath data={data} />
      <div className="grid items-start grid-cols-1 gap-6 lg:grid-cols-2">
        <DeadLetters rows={data.deadLetters} />
        <Reminders data={data} />
      </div>
      <RecentDeliveries rows={data.recent} />
      <div className="grid items-start grid-cols-1 gap-6 lg:grid-cols-2">
        <Failures rows={data.failures} />
        <div className="space-y-6">
          <Wiring config={data.config} />
          <Security counts={data.security} />
        </div>
      </div>
      <Chaos chaos={data.chaos} now={now} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Panel({ title, eyebrow, action, children, className }: { title: string; eyebrow?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("sheet", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-line bg-manila px-5 py-3">
        <div>
          {eyebrow && <p className="stamp text-[10px] text-ink-faint">{eyebrow}</p>}
          <h2 className=" text-lg font-semibold">{title}</h2>
        </div>
        {action}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Header({ data, now }: { data: Overview; now: number }) {
  const runNow = useAction(api.opsActions.runRemindersNow);
  const { run, pending } = useRunner();
  const chaosOn = data.chaos.expiresAt > now;
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="stamp mb-2 inline-block text-ink-faint">Convex ⇄ n8n, live</p>
        <h1 className=" text-[clamp(2.6rem,6vw,4.25rem)] font-semibold leading-[0.9]">Automation</h1>
        <p className="mt-3 max-w-xl text-[14px] font-medium">
          <span className="">
            Every email and reminder, from the moment Convex records it to the moment n8n confirms it went out. Updates as it happens.
          </span>
        </p>
      </div>
      <div className="flex items-center gap-2">
        {chaosOn && (
          <span className="stamp inline-flex items-center gap-1.5 rounded-full bg-tag px-2.5 py-0.5 text-shop-deep">
            <FlaskConical size={13} /> Chaos on · ends {timeUntil(data.chaos.expiresAt, now)}
          </span>
        )}
        <Button
          variant="secondary"
          loading={pending === "run"}
          onClick={async () => {
            const r = await run("run", () => runNow());
            if (r) (r.ok ? toast.success : toast.error)(r.message);
          }}
        >
          <Play size={14} /> Run reminders now
        </Button>
      </div>
    </div>
  );
}

function Alerts({ alerts }: { alerts: Overview["alerts"] }) {
  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line bg-moss px-4 py-3 text-sm font-semibold text-shop-deep">
        <CheckCircle2 size={16} /> No open alerts. Health checks run every 15 minutes; alerts resolve themselves when the condition clears.
      </div>
    );
  }
  return (
    <div className="space-y-2" role="status">
      {alerts.map((a) => (
        <div key={a._id} className="flex items-start gap-3 rounded-xl border border-line bg-brick-soft px-4 py-3">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-brick" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brick">{ALERT_LABEL[a.kind] ?? a.kind}</p>
            <p className="text-[13px] text-ink-soft">{a.message}</p>
          </div>
          <span className="stamp shrink-0 text-[10px] text-ink-faint">since {timeAgo(a.openedAt)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The signature panel: the delivery pipeline drawn as stations on a line,
 * with dead letters dropping off it. Counts are live.
 */
function SignalPath({ data }: { data: Overview }) {
  const p = data.pipeline;
  const stations: { label: string; value: number; sub: string; tone?: "warn" | "ok" | "ink" }[] = [
    { label: "Queued", value: p.pending, sub: "in the outbox" },
    { label: "In flight", value: p.delivering, sub: "leased, posting" },
    { label: "Retrying", value: p.retrying, sub: "backoff + jitter", tone: p.retrying ? "warn" : undefined },
    { label: "Accepted", value: p.delivered24h, sub: "by n8n · 24h", tone: "ink" },
    { label: "Confirmed", value: p.confirmed24h, sub: "receipt · 24h", tone: "ok" },
  ];
  const confirmRate = p.delivered24h ? Math.round((p.confirmed24h / p.delivered24h) * 100) : null;
  return (
    <section className="sheet overflow-hidden">
      <div className=" border-b border-line px-5 py-6 sm:px-8">
        <div className="relative">
          <div className="absolute left-[10%] right-[10%] top-[30px] h-0.5 bg-line" aria-hidden />
          <ol className="relative grid grid-cols-5 gap-2">
            {stations.map((s) => (
              <li key={s.label} className="flex min-w-0 flex-col items-center text-center">
                <span
                  className={cn(
                    "grid size-[60px] place-items-center border font-mono text-xl font-semibold tabular-nums",
                    s.tone === "warn" ? "border-loan bg-loan text-loan-ink" : s.tone === "ok" ? "border-shop bg-moss text-shop-deep" : s.tone === "ink" ? "border-line bg-ink text-panel" : "border-line bg-panel text-ink",
                  )}
                >
                  {s.value}
                </span>
                <span className="mt-2 text-[11px] font-semibold sm:text-[13px]">{s.label}</span>
                <span className="text-[11px] text-ink-faint">{s.sub}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-5 flex justify-center">
          <span
            className={cn(
              "stamp inline-flex items-center gap-1.5 border px-2 py-1",
              p.dead ? "border-brick/40 bg-brick-soft text-brick" : "border-dashed border-hole text-ink-faint",
            )}
          >
            ↳ Dead letters: {p.dead}
          </span>
        </div>
      </div>
      <dl className="grid grid-cols-2 divide-ink sm:grid-cols-4 sm:divide-x-2">
        <Metric label="p50 delivery" value={data.latency.p50 != null ? `${data.latency.p50} ms` : "—"} />
        <Metric label="p95 delivery" value={data.latency.p95 != null ? `${data.latency.p95} ms` : "—"} />
        <Metric label="Attempts · 24h" value={`${data.latency.attempts24h}`} sub={data.latency.failedAttempts24h ? `${data.latency.failedAttempts24h} failed${data.latency.chaosAttempts24h ? `, ${data.latency.chaosAttempts24h} injected` : ""}` : "none failed"} />
        <Metric label="Receipt rate · 24h" value={confirmRate != null ? `${confirmRate}%` : "—"} sub="sent, not just accepted" />
      </dl>
    </section>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="px-5 py-4">
      <dt className="stamp text-[10px] text-ink-faint">{label}</dt>
      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="text-[11px] text-ink-faint">{sub}</dd>}
    </div>
  );
}

function StatusBadge({ row }: { row: Pick<Delivery, "status" | "receiptAt"> }) {
  if (row.receiptAt) return <Badge tone="green">Confirmed</Badge>;
  switch (row.status) {
    case "delivered":
      return <Badge tone="ink">Accepted</Badge>;
    case "dead":
      return <Badge tone="red">Dead</Badge>;
    case "retrying":
      return <Badge tone="yellow">Retrying</Badge>;
    case "delivering":
      return <Badge tone="yellow">In flight</Badge>;
    default:
      return <Badge>Queued</Badge>;
  }
}

function DeadLetters({ rows }: { rows: Overview["deadLetters"] }) {
  const replay = useMutation(api.ops.replay);
  const replayAll = useMutation(api.ops.replayAllDead);
  const dismiss = useMutation(api.ops.dismiss);
  const { run, pending } = useRunner();
  return (
    <Panel
      eyebrow="Gave up after retries, or rejected outright"
      title="Dead letters"
      action={
        rows.length > 1 ? (
          <Button size="sm" variant="secondary" loading={pending === "all"} onClick={() => run("all", () => replayAll(), (n) => `Replaying ${n}`)}>
            <RotateCcw size={13} /> Replay all
          </Button>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-ink-soft">Empty. Every notification either went out or is still being retried.</p>
      ) : (
        <ul className="divide-y-2 divide-dashed divide-ink/15">
          {rows.map((r) => (
            <li key={r._id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {EVENT_LABEL[r.type] ?? r.type} → {r.recipient}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-brick" title={r.lastError ?? undefined}>
                  {r.lastStatusCode ? `HTTP ${r.lastStatusCode} · ` : ""}
                  {r.lastError ?? "unknown error"}
                </p>
                <p className="text-[11px] text-ink-faint">
                  {r.attempts} {r.attempts === 1 ? "attempt" : "attempts"} · {timeAgo(r.createdAt)} · ref {r.traceId.slice(0, 16)}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" loading={pending === `r-${r._id}`} onClick={() => run(`r-${r._id}`, () => replay({ outboxId: r._id }), "Replaying — same event id, so n8n dedupes if it already ran")}>
                  Replay
                </Button>
                <Button size="sm" variant="ghost" aria-label="Dismiss" loading={pending === `d-${r._id}`} onClick={() => run(`d-${r._id}`, () => dismiss({ outboxId: r._id }), "Dismissed")}>
                  <X size={14} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Reminders({ data }: { data: Overview }) {
  const t = data.reminders.today;
  const last = data.runs[0];
  return (
    <Panel eyebrow="Daily at 09:00 · n8n pulls, Convex leases" title="Overdue reminders">
      <div className="grid grid-cols-3 gap-3">
        <Count label="Sent today" value={t.sent} tone="ok" />
        <Count label="Leased" value={t.claimed} />
        <Count label="Failed today" value={t.failed} tone={t.failed ? "error" : undefined} />
      </div>
      <h3 className="stamp mt-5 text-[10px] text-ink-faint">Recent runs</h3>
      {data.runs.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">No runs reported yet. Start one with “Run reminders now”.</p>
      ) : (
        <table className="mt-2 w-full text-left text-[13px]">
          <thead className="text-[11px] text-ink-faint">
            <tr>
              <th className="py-1 font-medium">Finished</th>
              <th className="py-1 font-medium">Execution</th>
              <th className="py-1 text-right font-medium">Claimed</th>
              <th className="py-1 text-right font-medium">Sent</th>
              <th className="py-1 text-right font-medium">Failed</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-dashed divide-ink/15">
            {data.runs.slice(0, 6).map((r) => (
              <tr key={r.executionId}>
                <td className="py-1.5">{timeAgo(r.finishedAt)}</td>
                <td className="py-1.5 font-mono text-[11px] text-ink-faint">#{r.executionId}</td>
                <td className="py-1.5 text-right tabular-nums">{r.claimed}</td>
                <td className="py-1.5 text-right tabular-nums text-shop">{r.sent}</td>
                <td className={cn("py-1.5 text-right tabular-nums", r.failed && "font-semibold text-brick")}>{r.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {last && (
        <p className="mt-3 text-[11px] text-ink-faint">
          Dead-man&apos;s switch: an alert opens if no run reports for 26 hours. Last report {timeAgo(last.finishedAt)}.
        </p>
      )}
    </Panel>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone?: "ok" | "error" }) {
  return (
    <div className={cn("rounded-xl border border-line px-3 py-2.5", tone === "error" ? "bg-brick-soft" : tone === "ok" ? "bg-moss" : "bg-manila")}>
      <p className="font-mono text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-ink-soft">{label}</p>
    </div>
  );
}

function RecentDeliveries({ rows }: { rows: Delivery[] }) {
  const [open, setOpen] = useState<Id<"outbox"> | null>(null);
  return (
    <Panel eyebrow="Last 30 loan events" title="Deliveries">
      {rows.length === 0 ? (
        <EmptyState title="Nothing sent yet" body="Request a tool from another account and watch it appear here." className="py-8" />
      ) : (
        <div className="-mx-5 -my-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="stamp border-b border-line text-[10.5px] text-ink">
              <tr>
                <th className="px-5 py-2 font-medium">Event</th>
                <th className="px-2 py-2 font-medium">To</th>
                <th className="px-2 py-2 font-medium">Status</th>
                <th className="px-2 py-2 text-right font-medium">Tries</th>
                <th className="px-2 py-2 font-medium">Created</th>
                <th className="px-2 py-2 font-medium">Ref</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-dashed divide-ink/15">
              {rows.map((r) => (
                <Fragment key={r._id}>
                  <tr className="hover:bg-manila/60">
                    <td className="px-5 py-2">
                      {/* Membership events (join request, approved, suspended) have no loan: they belong to People. */}
                      <Link href={r.loanId ? `/loans/${r.loanId}` : "/admin/people"} className="font-semibold underline decoration-ink/30 decoration-2 underline-offset-2 hover:decoration-ink">
                        {EVENT_LABEL[r.type] ?? r.type}
                      </Link>
                    </td>
                    <td className="px-2 py-2">{r.recipient}</td>
                    <td className="px-2 py-2">
                      <StatusBadge row={r} />
                      {r.status === "retrying" && <span className="ml-1.5 text-[11px] text-ink-faint">next {timeUntil(r.nextAttemptAt)}</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.attempts}</td>
                    <td className="px-2 py-2 text-ink-soft">{timeAgo(r.createdAt)}</td>
                    <td className="px-2 py-2 font-mono text-[11px] text-ink-faint">{r.traceId.slice(0, 8)}</td>
                    <td className="px-5 py-2 text-right">
                      <button
                        onClick={() => setOpen(open === r._id ? null : r._id)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-ink-soft hover:text-ink"
                        aria-expanded={open === r._id}
                      >
                        Attempts <ChevronDown size={13} className={cn("transition-transform", open === r._id && "rotate-180")} />
                      </button>
                    </td>
                  </tr>
                  {open === r._id && (
                    <tr>
                      <td colSpan={7} className="bg-manila/60 px-5 py-3">
                        <Attempts outboxId={r._id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Attempts({ outboxId }: { outboxId: Id<"outbox"> }) {
  const rows = useQuery(api.ops.attempts, { outboxId });
  if (rows === undefined) return <Skeleton className="h-8" />;
  if (rows.length === 0) return <p className="text-[12px] text-ink-faint">No attempts yet.</p>;
  return (
    <ol className="space-y-1 font-mono text-[11px]">
      {rows.map((a) => (
        <li key={a.attempt} className="flex flex-wrap gap-x-3">
          <span className="text-ink-faint">#{a.attempt}</span>
          <span className={a.ok ? "text-shop" : "text-brick"}>{a.ok ? "ok" : "fail"}</span>
          <span>{a.statusCode ? `HTTP ${a.statusCode}` : "no response"}</span>
          <span className="text-ink-faint">{a.latencyMs} ms</span>
          {a.chaos && <span className="bg-tag px-1 text-ink">injected</span>}
          {a.error && <span className="text-ink-soft">{a.error}</span>}
          <span className="text-ink-faint">{timeAgo(a.at)}</span>
        </li>
      ))}
    </ol>
  );
}

function Failures({ rows }: { rows: Overview["failures"] }) {
  const ack = useMutation(api.ops.acknowledgeFailure);
  const { run, pending } = useRunner();
  return (
    <Panel eyebrow="Reported by the n8n error workflow" title="Workflow failures">
      {rows.length === 0 ? (
        <p className="text-sm text-ink-soft">No failures reported. If a node throws in either workflow, the error workflow posts a scrubbed report here.</p>
      ) : (
        <ul className="divide-y-2 divide-dashed divide-ink/15">
          {rows.map((f) => (
            <li key={f._id} className={cn("flex items-start gap-3 py-3 first:pt-0 last:pb-0", f.acknowledged && "opacity-55")}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {f.workflow}
                  {f.node && <span className="font-normal text-ink-soft"> · {f.node}</span>}
                </p>
                <p className="mt-0.5 line-clamp-2 font-mono text-[11px] text-brick">{f.message}</p>
                <p className="text-[11px] text-ink-faint">
                  execution #{f.executionId} · {timeAgo(f.at)}
                </p>
              </div>
              {!f.acknowledged && (
                <Button size="sm" variant="secondary" loading={pending === f._id} onClick={() => run(f._id, () => ack({ failureId: f._id }), "Acknowledged")}>
                  Acknowledge
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Wiring({ config }: { config: Overview["config"] }) {
  const row = (label: string, ok: boolean, value: ReactNode) => (
    <div className="flex items-start justify-between gap-4 py-2 text-[13px]">
      <dt className="text-ink-soft">{label}</dt>
      <dd className={cn("text-right font-mono text-[12px]", ok ? "text-ink" : "text-brick")}>{value}</dd>
    </div>
  );
  const ring = (r: Overview["config"]["outbound"]) =>
    r.configured ? (
      <>
        signs with <b>{r.activeKid}</b>
        {r.acceptedKids.length > 1 && <span className="text-ink-faint"> · accepts {r.acceptedKids.join(", ")}</span>}
      </>
    ) : (
      r.error ?? "not configured"
    );
  return (
    <Panel eyebrow="Key ids only — secrets never leave the server" title="Wiring" action={<KeyRound size={16} className="text-ink-faint" />}>
      <dl className="divide-y-2 divide-dashed divide-ink/15">
        {row("n8n webhook", !!config.webhookHost, config.webhookHost ?? "N8N_BASE_URL not set")}
        {row("Webhook bearer token", config.webhookTokenConfigured, config.webhookTokenConfigured ? "configured" : "missing")}
        {row("Convex → n8n keyring", config.outbound.configured, ring(config.outbound))}
        {row("n8n → Convex keyring", config.inbound.configured, ring(config.inbound))}
        {row("App URL in emails", !!config.appUrl, config.appUrl ?? "APP_URL not set")}
      </dl>
    </Panel>
  );
}

function Security({ counts }: { counts: Overview["security"] }) {
  const entries = Object.entries(counts);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  return (
    <Panel eyebrow="Requests to the n8n endpoints, last 24h" title="Rejected at the door" action={<ShieldAlert size={16} className={total ? "text-brick" : "text-ink-faint"} />}>
      {total === 0 ? (
        <p className="text-sm text-ink-soft">No unsigned, stale or forged requests.</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">
          {entries.map(([kind, n]) => (
            <li key={kind} className="flex justify-between">
              <span>{SECURITY_LABEL[kind] ?? kind}</span>
              <span className="font-mono tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/**
 * Failure injection. Retries, dead letters and replays are easy to claim and
 * hard to believe — this lets a reviewer cause them on purpose.
 */
function Chaos({ chaos, now }: { chaos: Overview["chaos"]; now: number }) {
  const setChaos = useMutation(api.ops.setChaos);
  const { run, pending } = useRunner();
  const active = chaos.expiresAt > now;
  const [rate, setRate] = useState(50);
  const [corrupt, setCorrupt] = useState(false);
  const [minutes, setMinutes] = useState(10);
  return (
    <section className="border border-dashed border-line bg-[repeating-linear-gradient(-45deg,var(--color-manila)_0_14px,var(--color-tag-soft)_14px_28px)]">
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
        <div className="max-w-xl">
          <p className="stamp text-[10px] text-ink-faint">Failure injection · time-boxed · audited</p>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <FlaskConical size={17} /> Chaos switch
          </h2>
          <p className="mt-1 text-[13px] text-ink-soft">
            Make outbound deliveries fail on purpose and watch the pipeline above retry with backoff, dead-letter, alert and recover on replay. Corrupted
            signatures prove n8n rejects forged events (401 → dead letter, no retries).
          </p>
        </div>
        {active && (
          <div className="text-right">
            <p className="stamp text-ink">
              {Math.round(chaos.failureRate * 100)}% failures{chaos.corruptSignatures ? " + bad signatures" : ""}
            </p>
            <p className="text-[11px] text-ink-faint">switches itself off {timeUntil(chaos.expiresAt, now)}</p>
          </div>
        )}
      </div>
      {!chaos.allowed ? (
        <p className="border-t border-dashed border-line px-5 py-4 text-[13px] text-ink-soft">
          Off on this deployment. Failure injection only runs where <code className="font-mono text-[12px]">DEMO_MODE=true</code>, never in production.
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-5 border-t border-dashed border-line px-5 py-4">
          <label className="text-[13px]">
            <span className="block font-semibold">Network failure rate · {rate}%</span>
            <input type="range" min={0} max={100} step={10} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="mt-1 w-48 accent-[var(--color-shop)]" />
          </label>
          <label className="inline-flex items-center gap-2 text-[13px] font-semibold">
            <input type="checkbox" checked={corrupt} onChange={(e) => setCorrupt(e.target.checked)} className="size-4 accent-[var(--color-brick)]" />
            Corrupt signatures
          </label>
          <label className="text-[13px]">
            <span className="block font-semibold">For</span>
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="mt-1 h-8 rounded-xl border border-line bg-panel px-2 text-[13px]">
              {[5, 10, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </label>
          <div className="ml-auto flex gap-2">
            {active && (
              <Button size="sm" variant="secondary" loading={pending === "off"} onClick={() => run("off", () => setChaos({ failureRate: 0, corruptSignatures: false, minutes: 0 }), "Chaos off")}>
                Turn off
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              disabled={rate === 0 && !corrupt}
              loading={pending === "on"}
              onClick={() => run("on", () => setChaos({ failureRate: rate / 100, corruptSignatures: corrupt, minutes }), `Chaos on for ${minutes} minutes`)}
            >
              {active ? "Update" : "Start chaos"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
