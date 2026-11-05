"use client";

import { useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { type MemberTarget, SuspendDialog } from "@/components/admin/Moderation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Textarea } from "@/components/ui/Field";
import { EmptyState, PageHeader, SectionTitle, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { timeAgo } from "@/lib/utils";

export default function PeoplePage() {
  return (
    <>
      <PageHeader eyebrow="Who's in the library" title="People" />
      <div className="space-y-12">
        <JoinQueue />
        <Members />
      </div>
    </>
  );
}

function JoinQueue() {
  const queue = useQuery(api.members.queue);
  const approve = useMutation(api.members.approve);
  const { run, pending } = useRunner();
  const [rejecting, setRejecting] = useState<MemberTarget | null>(null);
  return (
    <section>
      <SectionTitle count={queue?.length} hint="Check you recognise them — a street, a mutual neighbour, the note they left.">
        Waiting to join
      </SectionTitle>
      {queue === undefined ? (
        <Skeleton className="h-32" />
      ) : queue.length === 0 ? (
        <div className="tag-shadow px-5 py-6 text-[15px] font-semibold">Nobody waiting. New sign-ups land here when the library needs approval to join.</div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {queue.map((p) => (
            <li key={p._id} className="sheet flex flex-col">
              <div className="hazard h-2.5 border-b-2 border-ink" aria-hidden />
              <div className="flex-1 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-display text-2xl font-extrabold uppercase leading-none">{p.name}</p>
                  <span className="stamp text-[10px] text-ink-faint">asked {timeAgo(p.requestedAt)}</span>
                </div>
                <p className="mt-1 font-mono text-[12px] text-ink-soft">{p.email ?? "no email"}</p>
                {p.area && <p className="mt-2 text-[15px]"><b>Area:</b> {p.area}</p>}
                {p.note ? (
                  <blockquote className="mt-2 border-l-4 border-ink/30 pl-3 text-[15px] italic text-ink-soft">“{p.note}”</blockquote>
                ) : (
                  <p className="mt-2 text-[13px] text-ink-faint">No note left.</p>
                )}
              </div>
              <div className="flex gap-2 border-t-2 border-dashed border-ink/25 px-5 py-3">
                <Button size="sm" loading={pending === p._id} onClick={() => run(p._id, () => approve({ userId: p._id }), `${p.name.split(" ")[0]} is in — they'll get an email.`)}>
                  Let them in
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRejecting({ _id: p._id, name: p.name })}>
                  Turn down
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <RejectDialog target={rejecting} onClose={() => setRejecting(null)} />
    </section>
  );
}

function RejectDialog({ target, onClose }: { target: MemberTarget | null; onClose: () => void }) {
  const reject = useMutation(api.members.reject);
  const { run, pending } = useRunner();
  const [reason, setReason] = useState("");
  const first = target?.name.split(" ")[0] ?? "";
  async function submit() {
    if (!target) return;
    const ok = await run("reject", async () => {
      await reject({ userId: target._id, reason: reason.trim() || undefined });
      return true;
    }, `${first} won't be let in.`);
    if (ok) {
      setReason("");
      onClose();
    }
  }
  return (
    <Dialog open={target !== null} onClose={onClose} title={`Turn down ${first}?`}>
      <div className="space-y-4">
        <p className="text-[15px]">They&apos;ll see this when they sign in, with the contact email from Community settings. You can let them in later from the members list.</p>
        <Field label="Reason (optional)" htmlFor="reject-reason" hint={`Shown to ${first}. Up to ${LIMITS.statusReason.max} characters.`}>
          <Textarea id="reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={LIMITS.statusReason.max} placeholder="e.g. We're only open to Elm Street households for now." className="min-h-20" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} loading={pending === "reject"}>
            Turn down
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

const STATUS: Record<string, { label: string; tone: "green" | "red" | "neutral" }> = {
  active: { label: "Member", tone: "green" },
  suspended: { label: "Suspended", tone: "red" },
  rejected: { label: "Turned down", tone: "neutral" },
};

function Members() {
  const users = useQuery(api.admin.users);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const reinstate = useMutation(api.members.reinstate);
  const { run, pending } = useRunner();
  const [suspending, setSuspending] = useState<MemberTarget | null>(null);
  const [promoting, setPromoting] = useState<MemberTarget | null>(null);

  return (
    <section>
      <SectionTitle count={users?.length}>Members</SectionTitle>
      <p className="mb-4 max-w-3xl text-[14px] font-medium leading-[1.75] text-ink">
        <span className="on-board">A <b>Trusted lender</b> badge shows next to someone&apos;s name everywhere. Emails are masked on purpose. Admins can&apos;t suspend or demote other admins — that takes the
        deploy key.</span>
      </p>
      {users === undefined ? (
        <Skeleton className="h-64" />
      ) : users.length === 0 ? (
        <EmptyState title="No members yet" />
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[14px]">
            <thead className="border-b-[2.5px] border-ink bg-manila">
              <tr className="stamp text-[10.5px] text-ink">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="px-2 py-2.5 text-right">Listings</th>
                <th className="px-2 py-2.5 text-right">Lent</th>
                <th className="px-2 py-2.5">Joined</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-dashed divide-ink/15">
              {users.map((u) => {
                const status = STATUS[u.status] ?? { label: u.status, tone: "neutral" as const };
                const target = { _id: u._id as Id<"users">, name: u.name };
                return (
                  <tr key={u._id} className="align-top">
                    <td className="px-4 py-3">
                      <span className="flex flex-wrap items-center gap-1.5 font-bold">
                        {u.status === "active" ? (
                          <Link href={`/neighbours/${u._id}`} className="underline decoration-ink/30 decoration-2 underline-offset-2 hover:decoration-ink">
                            {u.name}
                          </Link>
                        ) : (
                          u.name
                        )}
                        {u.trustedLender && <ShieldCheck size={14} className="text-shop" aria-label="Trusted lender" />}
                        {u.role === "admin" && <Badge tone="ink">Admin</Badge>}
                        {u.isSelf && <Badge>You</Badge>}
                      </span>
                      <span className="mt-0.5 block font-mono text-[11.5px] text-ink-faint">
                        {u.email ?? "—"}
                        {u.area && ` · ${u.area}`}
                      </span>
                    </td>
                    <td className="px-2 py-3">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {u.statusReason && <span className="mt-1 block max-w-[16rem] text-[12px] text-ink-soft">“{u.statusReason}”</span>}
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums">{u.activeListings}</td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums">{u.completedLoans}</td>
                    <td className="px-2 py-3 text-ink-soft">{new Date(u.joinedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {u.status === "active" && !u.isSelf && (
                          <Button
                            size="sm"
                            variant={u.trustedLender ? "ghost" : "secondary"}
                            loading={pending === `t${u._id}`}
                            onClick={() =>
                              run(`t${u._id}`, () => setTrusted({ userId: u._id, trusted: !u.trustedLender }), u.trustedLender ? `Badge removed from ${u.name}` : `${u.name} is now a trusted lender`)
                            }
                          >
                            {u.trustedLender ? "Remove badge" : "Mark trusted"}
                          </Button>
                        )}
                        {u.status === "active" && !u.isSelf && u.role !== "admin" && (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => setPromoting(target)}>
                              Make admin
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => setSuspending(target)}>
                              Suspend
                            </Button>
                          </>
                        )}
                        {(u.status === "suspended" || u.status === "rejected") && (
                          <Button size="sm" loading={pending === `r${u._id}`} onClick={() => run(`r${u._id}`, () => reinstate({ userId: u._id }), `${u.name} is back in.`)}>
                            {u.status === "rejected" ? "Let them in" : "Reinstate"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <SuspendDialog target={suspending} onClose={() => setSuspending(null)} />
      <PromoteDialog target={promoting} onClose={() => setPromoting(null)} />
    </section>
  );
}

function PromoteDialog({ target, onClose }: { target: MemberTarget | null; onClose: () => void }) {
  const makeAdmin = useMutation(api.members.makeAdmin);
  const { run, pending } = useRunner();
  const first = target?.name.split(" ")[0] ?? "";
  async function submit() {
    if (!target) return;
    const ok = await run("promote", async () => {
      await makeAdmin({ userId: target._id });
      return true;
    }, `${first} is now an admin.`);
    if (ok) onClose();
  }
  return (
    <Dialog open={target !== null} onClose={onClose} title={`Make ${first} an admin?`}>
      <div className="space-y-4">
        <p className="text-[15px]">
          {first} will be able to let people in, handle reports, remove listings, suspend members and change community settings. They won&apos;t be able to read anyone&apos;s
          loan chat — nobody can.
        </p>
        <p className="text-[13px] text-ink-soft">This can&apos;t be undone from the app. Stepping an admin down takes the deploy key.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="dark" onClick={submit} loading={pending === "promote"}>
            Make admin
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
