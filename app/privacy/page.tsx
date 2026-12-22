import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CommunityName, ContactLink } from "@/app/landing";
import { ProsePage, PublicShell } from "@/components/layout/PublicShell";
import { publicPage } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What LendLoop stores, who can see it, how long it's kept, and how to download or delete it.",
  ...publicPage("/privacy"),
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-dashed border-line pt-5 first:border-t-0 first:pt-0">
      <h2 className=" text-2xl font-semibold">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

/**
 * Plain-language privacy notice. Every statement here is enforced in code —
 * see SECURITY.md for where.
 */
export default function PrivacyPage() {
  return (
    <PublicShell>
      <ProsePage eyebrow="In plain words" title="Your data">
        <div className="space-y-6 text-[15px] leading-relaxed">
          <p className="text-[17px] font-semibold">
            <CommunityName fallback="This library" /> keeps the least it can to get tools lent and returned. No ads, no analytics trackers, nothing sold.
          </p>

          <Section title="What's stored">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>From your sign-in: your name, email address and profile picture.</li>
              <li>What you add: a rough area (not your address), your join note, listings and their photos, private pickup details, loan requests, chat messages and any reports you file.</li>
              <li>A record of what happened to each loan, and an audit log of admin and account actions. The audit log holds ids and actions, not names, emails or message text.</li>
            </ul>
          </Section>

          <Section title="Who sees what">
            <ul className="list-disc space-y-1.5 pl-5">
              <li><b>Anyone:</b> tool names and categories, and how many are out. Nothing about who owns them.</li>
              <li><b>Members:</b> your first name and last initial, your rough area, your listings and your lending record.</li>
              <li><b>The lender you borrow from, and the borrower you lend to:</b> your pickup details once a loan is approved, and your chat on that loan.</li>
              <li><b>Admins:</b> your full name, a masked email (like a••••z@example.com) and every loan&apos;s status. Not your chats — nobody but the two of you can read those.</li>
            </ul>
          </Section>

          <Section title="Emails">
            <p>Emails say what changed — &ldquo;Priya approved your request for the drill&rdquo; — and link back here. They never include chat messages, notes, pickup details or anyone&apos;s address. You can turn each kind off in Settings; overdue reminders always go out.</p>
          </Section>

          <Section title="Photos">
            <p>Photos are shrunk in your browser before they&apos;re uploaded, which also strips hidden location data (EXIF/GPS) from the file.</p>
          </Section>

          <Section title="How long it's kept">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Chat on a loan: deleted six months after the loan ends.</li>
              <li>Delivery logs and security events: 30 days.</li>
              <li>Photos that were uploaded but never attached to a listing: deleted within about two days.</li>
              <li>Your account: until you delete it.</li>
            </ul>
          </Section>

          <Section title="Your choices">
            <ul className="list-disc space-y-1.5 pl-5">
              <li><b>Download</b> everything about you as a file, from Settings.</li>
              <li>
                <b>Delete</b> your account from Settings. Your listings come down, open requests are cancelled, your messages are erased and your sign-in is removed. Past loans
                stay in other people&apos;s history as &ldquo;Former neighbour&rdquo;.
              </li>
            </ul>
          </Section>

          <Section title="Who runs it">
            <p>
              The library is run by volunteer admins from the neighbourhood. Sign-in is handled by Clerk, data is stored with Convex, and emails are sent through the library&apos;s
              own mail provider. <ContactLink className="font-semibold underline" />
            </p>
          </Section>
        </div>
      </ProsePage>
    </PublicShell>
  );
}
