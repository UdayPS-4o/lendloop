"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Guidelines } from "@/components/membership/MembershipGate";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";
import { cn } from "@/lib/utils";

type Policy = "approval" | "open";
const POLICIES: { value: Policy; title: string; body: string }[] = [
  { value: "approval", title: "Admins approve", body: "New sign-ups wait in People until an admin lets them in. Invite links skip the wait." },
  { value: "open", title: "Anyone can join", body: "Anyone who signs in and accepts the house rules is in straight away." },
];

export default function CommunityPage() {
  const settings = useQuery(api.community.adminSettings);
  if (settings === undefined) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20 w-80" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  return (
    <>
      <PageHeader eyebrow="How the library runs" title="Community" />
      <div className="grid items-start gap-8 lg:grid-cols-[1.3fr_1fr]">
        <SettingsForm settings={settings} />
        <div className="space-y-6 lg:sticky lg:top-24">
          <InvitePanel code={settings.inviteCode} />
          <section className="sheet p-5">
            <h2 className="font-display text-xl font-extrabold uppercase tracking-[0.03em]">Clock</h2>
            <p className="mt-1 text-[15px]">
              Dates and overdue reminders run on <b className="font-mono text-[14px]">{settings.timeZone}</b> time.
            </p>
            <p className="mt-2 text-[13px] text-ink-soft">Set when the library is deployed (LENDLOOP_TIMEZONE), so every device agrees on what &ldquo;today&rdquo; is.</p>
          </section>
        </div>
      </div>
    </>
  );
}

type Settings = { name: string; tagline: string; joinPolicy: Policy; guidelines: string; contactEmail: string | null };

function SettingsForm({ settings }: { settings: Settings }) {
  const update = useMutation(api.community.update);
  const { run, pending } = useRunner();
  const [form, setForm] = useState(() => ({ ...settings, contactEmail: settings.contactEmail ?? "" }));
  const [preview, setPreview] = useState(false);
  // Compared against the live settings, roughly as the server will store them.
  const norm = (s: string | null) => (s ?? "").trim();
  const dirty =
    norm(form.name) !== settings.name ||
    norm(form.tagline) !== settings.tagline ||
    form.joinPolicy !== settings.joinPolicy ||
    norm(form.guidelines) !== norm(settings.guidelines) ||
    norm(form.contactEmail).toLowerCase() !== norm(settings.contactEmail);

  const set = <K extends keyof typeof form>(k: K) => (value: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    await run("save", () => update({ name: form.name, tagline: form.tagline, joinPolicy: form.joinPolicy, guidelines: form.guidelines, contactEmail: form.contactEmail || undefined }), "Community settings saved");
  }

  return (
    <form onSubmit={submit} className="sheet overflow-hidden">
      <div className="space-y-5 p-5 sm:p-6">
        <Field label="Library name" htmlFor="c-name" hint="Shown in the header, on the front page and in every email.">
          <Input id="c-name" value={form.name} onChange={(e) => set("name")(e.target.value)} minLength={LIMITS.communityName.min} maxLength={LIMITS.communityName.max} required />
        </Field>
        <Field label="Tagline" htmlFor="c-tagline" hint={`One line under the name on the front page. ${form.tagline.length}/${LIMITS.tagline.max}`}>
          <Input id="c-tagline" value={form.tagline} onChange={(e) => set("tagline")(e.target.value)} maxLength={LIMITS.tagline.max} />
        </Field>

        <fieldset>
          <legend className="mb-1.5 block text-[13px] font-bold uppercase tracking-[0.04em]">Who can join</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {POLICIES.map((p) => (
              <label
                key={p.value}
                className={cn(
                  "flex cursor-pointer gap-3 border-2 border-ink p-3 has-[:focus-visible]:shadow-[0_0_0_4px_var(--color-tag)]",
                  form.joinPolicy === p.value ? "bg-tag shadow-[var(--shadow-hard-sm)]" : "bg-panel hover:bg-manila",
                )}
              >
                <input type="radio" name="joinPolicy" value={p.value} checked={form.joinPolicy === p.value} onChange={() => set("joinPolicy")(p.value)} className="mt-1 size-4 accent-[var(--color-ink)]" />
                <span>
                  <span className="block text-[15px] font-bold">{p.title}</span>
                  <span className="mt-0.5 block text-[13px] text-ink-soft">{p.body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <div className="flex items-end justify-between gap-3">
            <label htmlFor="c-rules" className="block text-[13px] font-bold uppercase tracking-[0.04em]">
              House rules
            </label>
            <button type="button" onClick={() => setPreview((p) => !p)} className="text-[12px] font-bold uppercase tracking-[0.05em] underline decoration-2 underline-offset-4">
              {preview ? "Edit" : "Preview"}
            </button>
          </div>
          {preview ? (
            <div className="border-2 border-ink bg-panel p-4">
              <Guidelines text={form.guidelines} />
            </div>
          ) : (
            <Textarea id="c-rules" value={form.guidelines} onChange={(e) => set("guidelines")(e.target.value)} maxLength={LIMITS.guidelines.max} className="min-h-56 font-mono text-[13.5px] leading-relaxed" required />
          )}
          <p className="text-xs text-ink-faint">One rule per line. Everyone accepts these when they join, and they&apos;re on the front page.</p>
        </div>

        <Field label="Contact email" htmlFor="c-contact" hint="Optional. Shown to people who are turned down or suspended, and in the footer. Use a shared inbox, not your own.">
          <Input id="c-contact" type="email" value={form.contactEmail} onChange={(e) => set("contactEmail")(e.target.value)} placeholder="library@example.org" />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-3 border-t-[2.5px] border-ink bg-manila px-5 py-3 sm:px-6">
        <p className="text-[13px] font-semibold text-ink-soft">{dirty ? "Unsaved changes" : "Everything's saved"}</p>
        <Button type="submit" disabled={!dirty} loading={pending === "save"}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

function InvitePanel({ code }: { code: string | null }) {
  const rotate = useMutation(api.community.rotateInvite);
  const { run, pending } = useRunner();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Rendered only after the settings query resolves, i.e. in the browser.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const link = code ? `${origin}/join?code=${code}` : null;

  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="sheet overflow-hidden">
      <div className="plank px-5 py-3">
        <h2 className="font-stencil text-2xl font-black uppercase text-tag">Invite link</h2>
      </div>
      <div className="space-y-3 p-5">
        <p className="text-[15px]">Anyone with this link joins without waiting for approval. Share it on the street WhatsApp or a flyer, not in public.</p>
        {link ? (
          <div className="flex items-stretch border-2 border-ink">
            <code className="min-w-0 flex-1 truncate bg-white px-3 py-2.5 font-mono text-[12.5px]" title={link}>
              {link}
            </code>
            <button type="button" onClick={copy} className="inline-flex shrink-0 items-center gap-1.5 border-l-2 border-ink bg-tag px-3 text-[13px] font-bold uppercase" aria-live="polite">
              {copied ? <Check size={15} strokeWidth={3} /> : <Copy size={15} strokeWidth={2.5} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        ) : (
          <p className="text-[14px] text-ink-faint">No invite link yet.</p>
        )}
        <Button variant="secondary" size="sm" onClick={() => (code ? setConfirming(true) : run("rotate", () => rotate({}), "Invite link created"))} loading={pending === "rotate"}>
          <RefreshCw size={14} strokeWidth={2.5} /> {code ? "Make a new link" : "Create a link"}
        </Button>
      </div>
      <Dialog open={confirming} onClose={() => setConfirming(false)} title="Replace the invite link?">
        <div className="space-y-4">
          <p className="text-[15px]">The current link stops working straight away. People who already joined stay members. Do this if the link was shared somewhere it shouldn&apos;t be.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep this link
            </Button>
            <Button
              variant="danger"
              loading={pending === "rotate"}
              onClick={async () => {
                if (await run("rotate", () => rotate({}), "New invite link made — the old one no longer works")) setConfirming(false);
              }}
            >
              Make a new link
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
