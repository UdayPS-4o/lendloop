import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { cn, formatDay } from "@/lib/utils";

type Availability = FunctionReturnType<typeof api.tools.browse>[number]["availability"];

export function AvailabilityLine({ availability, isMine, className }: { availability: Availability; isMine: boolean; className?: string }) {
  if (availability.status === "available") {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold text-shop", className)}>
        <span className="size-2 rounded-full bg-shop" aria-hidden />
        Available
        {availability.nextBooking && (
          <span className="font-normal text-ink-faint">· booked from {formatDay(availability.nextBooking.startDate, false)}</span>
        )}
      </span>
    );
  }
  // Lateness is the lender's business, not the whole street's.
  if (availability.overdue && isMine) {
    return (
      <span className={cn("stamp inline-flex items-center gap-1.5 rounded bg-brick-soft px-1.5 py-0.5 text-brick", className)}>
        Overdue · due {formatDay(availability.until, false)}
      </span>
    );
  }
  return (
    <span className={cn("stamp inline-flex items-center gap-1.5 rounded bg-tag-soft px-1.5 py-0.5 text-[#6b5000]", className)}>
      {availability.overdue ? "Out on loan" : `Out · back ${formatDay(availability.until, false)}`}
    </span>
  );
}
