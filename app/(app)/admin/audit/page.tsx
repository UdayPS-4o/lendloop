"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import { Link2, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { cn, timeAgo } from "@/lib/utils";

export default function AuditPage() {
  const verdict = useQuery(api.ops.verifyAudit);
  const { results, status, loadMore } = usePaginatedQuery(api.ops.auditLog, {}, { initialNumItems: 40 });
  const brokenAt = verdict && !verdict.ok ? verdict.brokenAtSeq : null;

  return (
    <>
      <PageHeader eyebrow="Append-only, hash-chained" title="Audit log" />
      {verdict === undefined ? (
        <Skeleton className="mb-6 h-20" />
      ) : verdict.ok ? (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-line bg-moss px-4 py-3.5 shadow-[var(--shadow-hard-sm)]">
          <Link2 size={18} className="mt-0.5 text-shop" />
          <div className="text-sm text-shop-deep">
            <p className="font-semibold">Chain intact — {verdict.truncated ? "first " : ""}{verdict.checked} entries verified.</p>
            <p className="mt-0.5 text-[13px]">
              Each entry stores the SHA-256 of the one before it, so editing an entry, or deleting one from the middle, breaks every hash after it. Removing the newest entries can only be spotted by comparing the head with a copy kept elsewhere. Head{" "}
              <code className="font-mono text-[12px]">{verdict.headHash.slice(0, 16)}…</code> · re-verified live on every change.
            </p>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-line bg-brick-soft px-4 py-3.5 shadow-[var(--shadow-hard-sm)]" role="alert">
          <Link2Off size={18} className="mt-0.5 text-brick" />
          <div className="text-sm text-brick">
            <p className="font-semibold">Chain broken at entry #{verdict.brokenAtSeq}.</p>
            <p className="mt-0.5 text-[13px] text-ink-soft">
              {verdict.reason}. Something changed history outside the app (directly in the database). Treat entries from #{verdict.brokenAtSeq} on as untrusted.
            </p>
          </div>
        </div>
      )}

      {status === "LoadingFirstPage" ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead className="stamp border-b border-line bg-manila text-[10.5px] text-ink">
              <tr>
                <th className="px-5 py-2.5 font-medium">#</th>
                <th className="px-2 py-2.5 font-medium">When</th>
                <th className="px-2 py-2.5 font-medium">Who</th>
                <th className="px-2 py-2.5 font-medium">Action</th>
                <th className="px-2 py-2.5 font-medium">Target</th>
                <th className="px-2 py-2.5 font-medium">Details</th>
                <th className="px-5 py-2.5 font-medium">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-dashed divide-ink/15">
              {results.map((e) => {
                const broken = brokenAt !== null && e.seq >= brokenAt;
                return (
                  <tr key={e.seq} className={cn(broken && "bg-brick-soft/50")}>
                    <td className="px-5 py-2 font-mono text-[12px] text-ink-faint">{e.seq}</td>
                    <td className="px-2 py-2 text-ink-soft" title={new Date(e.at).toLocaleString()}>
                      {timeAgo(e.at)}
                    </td>
                    <td className="px-2 py-2">
                      {e.actor}
                      {e.actorRole === "admin" && <span className="ml-1 text-[10px] font-semibold text-ink-faint">admin</span>}
                    </td>
                    <td className="px-2 py-2 font-mono text-[12px]">{e.action}</td>
                    <td className="px-2 py-2 font-mono text-[11px] text-ink-faint">
                      {e.targetType}:{e.targetId.slice(0, 10)}
                    </td>
                    <td className="max-w-[220px] truncate px-2 py-2 font-mono text-[11px] text-ink-soft" title={e.details ? JSON.stringify(e.details) : undefined}>
                      {e.details ? Object.entries(e.details).map(([k, v]) => `${k}=${String(v)}`).join(" ") : ""}
                    </td>
                    <td className={cn("px-5 py-2 font-mono text-[11px]", broken ? "text-brick" : "text-ink-faint")}>{e.hash.slice(0, 10)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {status === "CanLoadMore" && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => loadMore(40)}>
            Older entries
          </Button>
        </div>
      )}
    </>
  );
}
