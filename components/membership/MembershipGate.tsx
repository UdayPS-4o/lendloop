"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { Clock3, DoorOpen, Mail, Ticket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/domain";
import { invite } from "@/lib/community";
import { useRunner } from "@/lib/useAction";
import { timeAgo } from "@/lib/utils";

type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;
type Community = FunctionReturnType<typeof api.community.publicInfo> | undefined;

/** Everyone who's signed in but not (yet, or any more) a member lands here. */
export function MembershipGate({ me, community }: { me: Me; community: Community }) {
  if (me.status === "new") return <JoinScreen me={me} community={community} />;
  if (me.status === "pending") return <PendingScreen community={community} />;
  return <ClosedDoor me={me} community={community} />;
}

export function Guidelines({ text, className }: { text: string; className?: string }) {
  const rules = text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  return (
    <ol className={className}>
      {rules.map((rule, i) => (
        <li key={i} className="flex gap-3 border-t border-dashed border-line py-3 first:border-t-0 first:pt-0">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink font-mono text-xs font-semibold text-white">{i + 1}</span>
          <span className="pt-0.5 text-[15px] leading-relaxed text-ink">{rule}</span>
        </li>
      ))}
    </ol>
  );
}

function JoinScreen({ me, community }: { me: Me; community: Community }) {
  const join = useMutation(api.users.join);
  const { run, pending } = useRunner();
  const [code] = useState(() => invite.read());
  const [area, setArea] = useState(me.area ?? "");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [badCode, setBadCode] = useState(false);
  const name = community?.name ?? "LendLoop";
  const straightIn = community?.joinPolicy === "open" || (!!code && !badCode);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!accepted) return;
    const usingCode = !!code && !badCode;
    const result = await run("join", async () => {
      try {
        return await join({ acceptGuidelines: true, inviteCode: usingCode ? code : undefined, area: area.trim() || undefined, note: note.trim() || undefined });
      } catch (err) {
        // An expired link shouldn't trap anyone: fall back to asking an admin.
        if (usingCode && err instanceof ConvexError && (err.data as { code?: string }).code === "INVALID_INPUT") {
          invite.clear();
          setBadCode(true);
        }
        throw err;
      }
    });
    if (result) invite.clear();
  }

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-8 lg:grid-cols-[1fr_1.1fr]">
      <section>
        <p className="stamp mb-3 inline-flex items-center gap-1.5 text-ink-faint">
          <DoorOpen size={13} /> Welcome, {me.name.split(" ")[0]}
        </p>
        <h1 className=" text-[clamp(2.6rem,6vw,4.5rem)] font-semibold leading-[0.9] text-ink">Join {name}</h1>
        <p className="mt-4 max-w-md text-[17px] font-medium leading-[1.75] text-ink">
          <span className="">{community?.tagline ?? "Borrow what you need. Lend what you don't."}</span>
        </p>
        <div className="sheet mt-7 p-5">
          <p className="stamp mb-3 text-ink-faint">House rules</p>
          {community ? <Guidelines text={community.guidelines} /> : null}
        </div>
      </section>

      <form onSubmit={submit} className="sheet space-y-5 p-5 sm:p-7" noValidate>
        {code && !badCode ? (
          <p className="flex items-center gap-2 rounded-xl border border-line bg-tag px-3 py-2 text-sm font-semibold">
            <Ticket size={16} /> You were invited — you&apos;re in as soon as you join.
          </p>
        ) : community?.joinPolicy === "approval" ? (
          <p className="flex items-start gap-2 rounded-xl border border-line bg-manila px-3 py-2 text-sm font-medium">
            <Clock3 size={16} className="mt-0.5 shrink-0" />
            An admin lets new members in, usually within a day. You&apos;ll get an email when you&apos;re approved.
          </p>
        ) : null}
        {badCode && <p className="rounded-xl border border-line bg-brick-soft px-3 py-2 text-sm font-semibold text-brick">That invite link has expired, so this will go to an admin instead.</p>}

        <Field label="Your area" htmlFor="join-area" hint="Roughly where you are, so neighbours know how far a pickup is. Never your address.">
          <Input id="join-area" value={area} onChange={(e) => setArea(e.target.value)} maxLength={LIMITS.area.max} placeholder="Elm St, north end" autoComplete="off" />
        </Field>
        {!straightIn && (
          <Field label="A note for the admins" htmlFor="join-note" hint={`Optional. Who you are or who told you about it. Only admins see this. ${note.length}/${LIMITS.joinNote.max}`}>
            <Textarea id="join-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={LIMITS.joinNote.max} placeholder="We moved into no. 14 last month — Tom next door told us about it." className="min-h-20" />
          </Field>
        )}
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel p-3">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-ink)]" />
          <span className="text-[15px] font-semibold">I&apos;ve read the house rules and I&apos;ll stick to them.</span>
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={!accepted} loading={pending === "join"}>
          {straightIn ? `Join ${name}` : "Ask to join"}
        </Button>
        <p className="text-xs text-ink-faint">
          Neighbours see your first name and last initial, your area and what you lend. Never your email.{" "}
          <Link href="/privacy" className="font-semibold underline">How we handle your data</Link>
        </p>
      </form>
    </div>
  );
}

function PendingScreen({ community }: { community: Community }) {
  return (
    <div className="mx-auto max-w-xl">
      <div className="sheet p-6 sm:p-8">
        <p className="stamp inline-flex items-center gap-1.5 rounded-full bg-tag px-2.5 py-0.5 text-shop-deep">
          <Clock3 size={13} /> Waiting at the door
        </p>
        <h1 className="mt-4 text-5xl font-semibold leading-[0.9]">You&apos;re on the list</h1>
        <p className="mt-4 text-[16px] leading-relaxed">
          An admin of <b>{community?.name ?? "the community"}</b> will let you in soon. We&apos;ll email you the moment you&apos;re approved — then
          you can borrow and lend straight away.
        </p>
        <div className="mt-6 flex flex-wrap gap-3 border-t border-dashed border-line pt-5 text-sm">
          <Link href="/guidelines" className="font-semibold underline underline-offset-4">Read the house rules</Link>
          <Link href="/settings" className="font-semibold underline underline-offset-4">Your account &amp; data</Link>
        </div>
      </div>
    </div>
  );
}

function ClosedDoor({ me, community }: { me: Me; community: Community }) {
  const suspended = me.status === "suspended";
  return (
    <div className="mx-auto max-w-xl">
      <div className="sheet overflow-hidden">
        <div className="hazard h-3 border-b border-line" aria-hidden />
        <div className="p-6 sm:p-8">
          <h1 className=" text-5xl font-semibold leading-[0.9]">
            {suspended ? "Membership paused" : "Request not approved"}
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed">
            {suspended
              ? `An admin of ${community?.name ?? "the community"} has paused your membership, so you can't borrow or lend for now.`
              : `An admin of ${community?.name ?? "the community"} didn't approve your request to join.`}
          </p>
          {me.statusReason && (
            <blockquote className="mt-4 border-l border-line bg-manila px-4 py-3 text-[15px] font-medium">“{me.statusReason}”</blockquote>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-dashed border-line pt-5 text-sm">
            {community?.contactEmail && (
              <a href={`mailto:${community.contactEmail}`} className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
                <Mail size={15} /> Contact the admins
              </a>
            )}
            <Link href="/settings" className="font-semibold underline underline-offset-4">Download or delete your data</Link>
          </div>
          {me.memberSince && <p className="mt-4 text-xs text-ink-faint">Member since {timeAgo(me.memberSince)}.</p>}
        </div>
      </div>
    </div>
  );
}
