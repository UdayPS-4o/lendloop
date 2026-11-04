"use client";

import { useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { useRunner } from "@/lib/useAction";
import { timeAgo } from "@/lib/utils";

export default function PeoplePage() {
  const users = useQuery(api.admin.users);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { run, pending } = useRunner();

  return (
    <>
      <PageHeader eyebrow="Members of the board" title="People" />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-ink-soft">
        The <span className="font-semibold text-shop">Trusted lender</span> badge shows next to someone&apos;s name on every listing and request. Emails are
        masked here on purpose; roles can only be changed with the deployment key, not from this page.
      </p>
      {users === undefined ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-line text-[11px] text-ink-faint">
              <tr>
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-2 py-2.5 font-medium">Email</th>
                <th className="px-2 py-2.5 text-right font-medium">Listings</th>
                <th className="px-2 py-2.5 text-right font-medium">Loans completed</th>
                <th className="px-2 py-2.5 font-medium">Joined</th>
                <th className="px-5 py-2.5 text-right font-medium">Trusted lender</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u._id}>
                  <td className="px-5 py-2.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      {u.name}
                      {u.trustedLender && <ShieldCheck size={13} className="text-shop" aria-label="Trusted lender" />}
                      {u.role === "admin" && <Badge tone="ink">admin</Badge>}
                      {u.isSelf && <Badge>you</Badge>}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-[12px] text-ink-soft">{u.email ?? "—"}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{u.activeListings}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{u.completedLoans}</td>
                  <td className="px-2 py-2.5 text-ink-soft">{timeAgo(u.joinedAt)}</td>
                  <td className="px-5 py-2.5 text-right">
                    {u.isSelf ? (
                      <span className="text-[11px] text-ink-faint" title="Another admin has to badge you">Not for yourself</span>
                    ) : (
                      <Button
                        size="sm"
                        variant={u.trustedLender ? "secondary" : "primary"}
                        loading={pending === u._id}
                        onClick={() =>
                          run(u._id, () => setTrusted({ userId: u._id, trusted: !u.trustedLender }), u.trustedLender ? `Badge removed from ${u.name}` : `${u.name} is now a trusted lender`)
                        }
                      >
                        {u.trustedLender ? "Remove badge" : "Mark trusted"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
