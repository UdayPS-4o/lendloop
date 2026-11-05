import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { cn, formatDay } from "@/lib/utils";

type Availability = FunctionReturnType<typeof api.tools.browse>[number]["availability"];

export function AvailabilityLine({ availability, isMine, className }: { availability: Availability; isMine: boolean; className?: string }) {
  if (availability.status === "available") {
    return (
      <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 text-[13px] font-bold text-shop", className)}>
        <span className="size-2.5 border-[1.5px] border-ink bg-[#21b35f]" aria-hidden />
        Available
        {availability.nextBooking && <span className="font-medium text-ink-faint">· booked from {formatDay(availability.nextBooking.startDate, false)}</span>}
      </span>
    );
  }
  // Lateness is the lender's business, not the whole street's.
  if (availability.overdue && isMine) {
    return <span className={cn("stamp inline-flex items-center border-[1.5px] border-ink bg-red px-1.5 py-px text-white", className)}>Overdue · due {formatDay(availability.until, false)}</span>;
  }
  return (
    <span className={cn("stamp inline-flex items-center border-[1.5px] border-ink bg-tag px-1.5 py-px text-ink", className)}>
      {availability.overdue ? "Out on loan" : `Out · back ${formatDay(availability.until, false)}`}
    </span>
  );
}

/** Rubber stamp across a tag whose tool is out. */
export function OutStamp({ availability, className }: { availability: Availability; className?: string }) {
  if (availability.status !== "on_loan") return null;
  return (
    <span
      className={cn(
        "pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[9deg] border-[3px] border-red bg-panel/85 px-3 py-1 text-center font-stencil text-xl font-black uppercase leading-none tracking-[0.08em] text-red",
        className,
      )}
      aria-hidden
    >
      On loan
      {!availability.overdue && <span className="mt-0.5 block font-mono text-[10px] font-bold tracking-[0.1em]">back {formatDay(availability.until, false)}</span>}
    </span>
  );
}
