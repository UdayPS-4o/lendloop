"use client";

import { useClerk } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, Download, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Toggle } from "@/components/ui/Field";
import { PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";

const STATUS_LABEL: Record<string, string> = {
  active: "Member",
  new: "Not joined yet",
  pending: "Waiting for approval",
  suspended: "Suspended",
  rejected: "Not approved",
  left: "Left",
};

/** Everything a person controls about their own account. Works before joining too. */
export function Settings() {
  const me = useQuery(api.users.me);
  // null: the shell is still creating the record on a first visit.
  if (!me) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Skeleton className="h-20 w-72" />
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  const member = me.status === "active";
  return (
    <div className="mx-auto max-w-3xl">
      {!member && (
        <Link href="/board" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-faint no-underline hover:text-ink">
          <ArrowLeft size={15} strokeWidth={2.5} /> Back
        </Link>
      )}
      <PageHeader eyebrow="Your account" title="Settings" />
      <div className="space-y-6">
        <Panel title="You">
          <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[9rem_1fr]">
            <dt className="stamp pt-0.5 text-ink-faint">Shown as</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <b>{me.publicName}</b>
              {me.role === "admin" && <Badge tone="ink">Admin</Badge>}
              {me.trustedLender && (
                <Badge tone="green">
                  <ShieldCheck size={12} /> Trusted lender
                </Badge>
              )}
            </dd>
            <dt className="stamp pt-0.5 text-ink-faint">Email</dt>
            <dd>
              {me.email ?? "—"} <span className="text-[13px] text-ink-faint">· never shown to neighbours</span>
            </dd>
            <dt className="stamp pt-0.5 text-ink-faint">Status</dt>
            <dd>
              {STATUS_LABEL[me.status] ?? me.status}
              {me.memberSince && <span className="text-ink-faint"> since {new Date(me.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>}
            </dd>
          </dl>
          <p className="mt-4 text-[13px] text-ink-soft">Your name and photo come from your sign-in account. Change them from the avatar menu, top right.</p>
          {me.role === "admin" && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/admin/people" className={buttonClass("dark", "sm")}>
                People & requests
              </Link>
              <Link href="/admin/community" className={buttonClass("secondary", "sm")}>
                Community settings
              </Link>
            </div>
          )}
        </Panel>

        {member && <AreaPanel key={me.area ?? ""} initial={me.area} />}
        {member && <EmailPanel prefs={me.notify} />}
        <DataPanel />
        <LeavePanel isAdmin={me.role === "admin"} />
      </div>
    </div>
  );
}

function Panel({ title, hint, children, danger }: { title: string; hint?: ReactNode; children: ReactNode; danger?: boolean }) {
  return (
    <section className="sheet overflow-hidden">
      <div className={danger ? "border-b border-line bg-brick-soft px-5 py-2.5" : "border-b border-line bg-manila px-5 py-2.5"}>
        <h2 className={danger ? "text-lg font-semibold text-brick" : "text-lg font-semibold"}>
          {title}
        </h2>
        {hint && <p className={danger ? "text-[13px] text-brick" : "text-[13px] text-ink-soft"}>{hint}</p>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function AreaPanel({ initial }: { initial: string | null }) {
  const update = useMutation(api.users.updateProfile);
  const { run, pending } = useRunner();
  const [area, setArea] = useState(initial ?? "");
  const dirty = area.trim() !== (initial ?? "");
  return (
    <Panel title="Where you are" hint="A street or landmark, not your address. Members see it, so they can judge how far a pickup is.">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run("area", () => update({ area: area.trim() || undefined }), "Saved");
        }}
      >
        <div className="min-w-0 flex-1 basis-64">
          <Field label="Rough area" htmlFor="area">
            <Input id="area" value={area} onChange={(e) => setArea(e.target.value)} maxLength={LIMITS.area.max} placeholder="e.g. Top of Elm St, near the school" />
          </Field>
        </div>
        <Button type="submit" variant="dark" disabled={!dirty} loading={pending === "area"}>
          Save area
        </Button>
      </form>
    </Panel>
  );
}

function EmailPanel({ prefs }: { prefs: { requests: boolean; updates: boolean; messages: boolean; reminders: boolean } }) {
  const save = useMutation(api.users.setNotifications);
  const { run } = useRunner();
  const set = (key: keyof typeof prefs) => (value: boolean) => void run("prefs", () => save({ ...prefs, [key]: value }), value ? "Emails on" : "Emails off");
  return (
    <Panel title="Emails" hint="Emails say what changed and link back here. They never include messages, notes or addresses.">
      <div className="space-y-5">
        <Toggle checked={prefs.requests} onChange={set("requests")} label="Requests for my tools" description="Someone asks to borrow something of yours, or cancels." />
        <Toggle checked={prefs.updates} onChange={set("updates")} label="Answers to my requests" description="A lender says yes or no, or marks a loan returned." />
        <Toggle checked={prefs.messages} onChange={set("messages")} label="New chat messages" description="At most one nudge per loan every ten minutes." />
        <Toggle checked={prefs.reminders} onChange={set("reminders")} label="Due-tomorrow heads-up" description="One email at 09:00 the day before a tool you borrowed is due back." />
        <p className="border-t border-dashed border-line pt-4 text-[13px] text-ink-soft">
          Overdue reminders always go out, whatever you choose above. They&apos;re how tools find their way home.
        </p>
      </div>
    </Panel>
  );
}

function DataPanel() {
  const exportData = useMutation(api.account.exportData);
  const { run, pending } = useRunner();
  async function download() {
    const data = await run("export", () => exportData({}));
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lendloop-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Panel title="Your data" hint="Your profile, listings, loans and the messages you wrote, as a JSON file.">
      <Button variant="secondary" onClick={download} loading={pending === "export"}>
        <Download size={16} strokeWidth={2.5} /> Download my data
      </Button>
    </Panel>
  );
}

function LeavePanel({ isAdmin }: { isAdmin: boolean }) {
  const deleteAccount = useMutation(api.account.deleteAccount);
  const { signOut } = useClerk();
  const { run, pending } = useRunner();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  async function onDelete() {
    const ok = await run("delete", async () => {
      await deleteAccount({ confirm: "DELETE" });
      return true;
    }, "Your account is deleted. Thanks for sharing.");
    if (ok) await signOut({ redirectUrl: "/" });
  }
  return (
    <Panel title="Leave the library" danger>
      <p className="text-[15px]">
        Deletes your account: your listings come off the board, open requests are cancelled, and your messages are erased. Past loans stay in other people&apos;s history as
        &ldquo;Former neighbour&rdquo;. You can&apos;t undo this.
      </p>
      {isAdmin && <p className="mt-2 text-[13px] text-ink-soft">You&apos;re an admin — make someone else an admin first if you&apos;re the only one.</p>}
      <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
        <Trash2 size={16} strokeWidth={2.5} /> Delete my account
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Delete your account?">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm === "DELETE") void onDelete();
          }}
        >
          <p className="text-[15px]">Anything you&apos;ve lent out must be marked returned, and anything you&apos;ve borrowed handed back, first.</p>
          <Field label="Type DELETE to confirm" htmlFor="confirm-delete">
            <Input id="confirm-delete" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="characters" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" disabled={confirm !== "DELETE"} loading={pending === "delete"}>
              Delete account
            </Button>
          </div>
        </form>
      </Dialog>
    </Panel>
  );
}
