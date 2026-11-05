import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { localToday } from "./dates";

export type Availability =
  | { status: "available"; nextBooking: { startDate: string; endDate: string } | null }
  | { status: "on_loan"; until: string; overdue: boolean };

/** Approved loans that have not been returned: current + upcoming bookings. */
export async function approvedLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
}

export function computeAvailability(
  loans: Pick<Doc<"loans">, "startDate" | "endDate">[],
  today: string = localToday(),
): Availability {
  // A loan is "out" from its start date until it is marked returned,
  // even past its end date (that's what overdue means).
  const out = loans
    .filter((l) => l.startDate <= today)
    .sort((a, b) => a.endDate.localeCompare(b.endDate))[0];
  if (out) return { status: "on_loan", until: out.endDate, overdue: out.endDate < today };
  const next = loans
    .filter((l) => l.startDate > today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return {
    status: "available",
    nextBooking: next ? { startDate: next.startDate, endDate: next.endDate } : null,
  };
}
