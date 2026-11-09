import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { cn, formatDay } from "@/lib/utils";

type Availability = FunctionReturnType<typeof api.tools.browse>[number]["availability"];

const PILL = "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium";
const Dot = () => <span className="size-1.5 rounded-full bg-current" aria-hidden />;

/** Availability as a status pill (`pill`) or as plain text with a dot. */
export function AvailabilityLine({ availability, isMine, className, pill = false }: { availability: Availability; isMine: boolean; className?: string; pill?: boolean }) {
  if (availability.status === "available") {
    return (
      <span className={cn(pill ? cn(PILL, "bg-moss text-shop-deep") : "inline-flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-shop-deep", className)}>
        <Dot />
        Available
        {!pill && availability.nextBooking && <span className="font-normal text-ink-faint">· booked from {formatDay(availability.nextBooking.startDate, false)}</span>}
      </span>
    );
  }
  // Lateness is the lender's business, not the whole street's.
  if (availability.overdue && isMine) {
    return (
      <span className={cn(PILL, "bg-brick-soft text-brick", className)}>
        <Dot />
        On loan · overdue since {formatDay(availability.until, false)}
      </span>
    );
  }
  return (
    <span className={cn(PILL, "bg-loan text-loan-ink", className)}>
      <Dot />
      {availability.overdue ? "On loan" : `Back ${formatDay(availability.until, false)}`}
    </span>
  );
}

/** Dims the photo of a tool that's out. The pill says when it's back, so nothing else is painted on. */
export function OutStamp({ availability, className }: { availability: Availability; className?: string }) {
  if (availability.status !== "on_loan") return null;
  return <span className={cn("pointer-events-none absolute inset-0 rounded-[inherit] bg-white/40", className)} aria-hidden />;
}
