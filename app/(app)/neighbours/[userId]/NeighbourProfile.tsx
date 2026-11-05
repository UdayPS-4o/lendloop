"use client";

import { useQuery } from "convex/react";
import { ArrowLeft, Flag, MapPin, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ReportDialog } from "@/components/reports/ReportDialog";
import { ToolPhoto } from "@/components/tools/ToolPhoto";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState, SectionTitle, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS } from "@/convex/lib/domain";

/** What helps you decide whether to lend to, or borrow from, someone. */
export function NeighbourProfile({ userId }: { userId: Id<"users"> }) {
  const p = useQuery(api.users.profile, { userId });
  const [reporting, setReporting] = useState(false);
  if (p === undefined) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  const first = p.name.split(" ")[0];
  const since = p.memberSince ? new Date(p.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : null;

  return (
    <>
      <Link href="/board" className="mb-6 inline-flex items-center gap-1.5 bg-ink px-2 py-1 text-[13px] font-bold uppercase tracking-[0.05em] text-manila hover:text-tag">
        <ArrowLeft size={15} strokeWidth={2.5} /> The board
      </Link>

      <section className="sheet overflow-hidden">
        <div className="plank flex flex-wrap items-end justify-between gap-4 px-5 py-5 sm:px-7">
          <div className="min-w-0">
            <p className="stamp text-manila">{p.isMe ? "How neighbours see you" : "Neighbour"}</p>
            <h1 className="mt-1 font-stencil text-[clamp(2.6rem,6vw,4rem)] font-black uppercase leading-[0.9] text-tag">{p.name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-manila">
              {p.area && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={15} /> {p.area}
                </span>
              )}
              {since && <span>Member since {since}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {p.trusted && (
              <Badge tone="green">
                <ShieldCheck size={12} /> Trusted lender
              </Badge>
            )}
            {p.isAdmin && <Badge tone="yellow">Admin</Badge>}
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x-[2.5px] divide-ink">
          <Stat label="Times lent" value={String(p.stats.lent)} />
          <Stat label="Times borrowed" value={String(p.stats.borrowed)} />
          <Stat label="Back on time" value={p.stats.onTime === null ? "—" : `${p.stats.onTime}%`} hint={p.stats.onTime === null ? "No returns yet" : undefined} />
        </dl>
      </section>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-ink">
          <span className="on-board">Counts include finished loans only. &ldquo;On time&rdquo; means back by the day after it was due.</span>
        </p>
        {p.isMe ? (
          <Link href="/settings" className={buttonClass("secondary", "sm")}>
            Edit your area
          </Link>
        ) : (
          <button onClick={() => setReporting(true)} className="inline-flex items-center gap-1 bg-ink px-2 py-1 text-[13px] font-semibold text-manila hover:text-tag">
            <Flag size={13} /> Report {first}
          </button>
        )}
      </div>

      <section className="mt-10">
        <SectionTitle count={p.tools.length}>{p.isMe ? "Your tools" : `${first}'s tools`}</SectionTitle>
        {p.tools.length === 0 ? (
          <EmptyState title="Nothing hung up yet" body={p.isMe ? "List something from My tools and it'll show here." : `${first} hasn't listed anything.`} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {p.tools.map((t) => (
              <li key={t._id}>
                <Link href={`/tools/${t._id}`} className="sheet press flex items-center gap-3 p-3">
                  <ToolPhoto url={t.photoUrl} category={t.category} name={t.name} className="aspect-square w-16 shrink-0" iconSize={26} />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-xl font-extrabold uppercase leading-tight">{t.name}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="stamp text-[10px] text-ink-faint">{CATEGORY_LABELS[t.category]}</span>
                      {t.available ? <Badge tone="green">In</Badge> : <Badge tone="yellow">Out</Badge>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!p.isMe && <ReportDialog open={reporting} onClose={() => setReporting(false)} target={{ userId: p._id }} label={p.name} />}
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-4 py-4 text-center sm:px-6">
      <dt className="stamp text-[10px] text-ink-faint sm:text-[11px]">{label}</dt>
      <dd className="mt-1 font-stencil text-4xl font-black leading-none sm:text-5xl">{value}</dd>
      {hint && <dd className="mt-1 text-[11px] text-ink-faint">{hint}</dd>}
    </div>
  );
}
