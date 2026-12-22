import { AlertTriangle, BellRing, CheckCheck, Loader2, Send } from "lucide-react";
import type { ReactNode } from "react";
import { cn, timeAgo } from "@/lib/utils";

export type Automation = {
  lastReminderAt: number | null;
  reminderCount: number;
  lastNotice: null | { type: string; status: string; at: number; confirmed: boolean };
};

const WHO_IS_TOLD: Record<string, "lender" | "borrower"> = {
  "loan.requested": "lender",
  "loan.cancelled": "lender",
  "loan.approved": "borrower",
  "loan.declined": "borrower",
  "loan.returned": "borrower",
};

/**
 * The automation behind a loan, in plain words: who got told what, and
 * whether n8n confirmed it. `viewerRole` is the viewer's side of the loan;
 * an admin looking in is an "observer" and is never "you".
 */
export function AutomationLine({ automation, viewerRole, className }: { automation: Automation; viewerRole: "lender" | "borrower" | "observer"; className?: string }) {
  const items: { icon: ReactNode; text: string; tone: "ok" | "muted" | "warn" | "error" }[] = [];
  const n = automation.lastNotice;
  if (n) {
    const recipient = WHO_IS_TOLD[n.type] ?? "lender";
    const who = recipient === viewerRole ? "You were" : recipient === "lender" ? "Lender" : "Borrower";
    if (n.confirmed) items.push({ icon: <CheckCheck size={13} />, text: `${who} notified ${timeAgo(n.at)}`, tone: "ok" });
    else if (n.status === "dead") items.push({ icon: <AlertTriangle size={13} />, text: "Notification failed — the team has been alerted", tone: "error" });
    else if (n.status === "delivered") items.push({ icon: <Send size={13} />, text: "Notification handed to the mailer", tone: "muted" });
    else items.push({ icon: <Loader2 size={13} className="animate-spin motion-reduce:animate-none" />, text: n.status === "retrying" ? "Notification retrying…" : "Sending notification…", tone: "muted" });
  }
  if (automation.reminderCount > 0 && automation.lastReminderAt) {
    const count = automation.reminderCount > 1 ? ` (${automation.reminderCount} so far)` : "";
    items.push({
      icon: <BellRing size={13} />,
      text: `${viewerRole === "borrower" ? "Reminder sent to you" : "Borrower reminded"} ${timeAgo(automation.lastReminderAt)}${count}`,
      tone: "warn",
    });
  }
  if (items.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs", className)}>
      {items.map((i) => (
        <li
          key={i.text}
          className={cn(
            "inline-flex items-center gap-1.5",
            "font-semibold",
            i.tone === "ok" && "text-shop",
            i.tone === "muted" && "text-ink-faint",
            i.tone === "warn" && "text-ink",
            i.tone === "error" && "text-brick",
          )}
        >
          {i.icon}
          {i.text}
        </li>
      ))}
    </ul>
  );
}
