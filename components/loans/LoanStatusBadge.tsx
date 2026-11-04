import { Badge } from "@/components/ui/Badge";
import type { LoanStatus } from "@/convex/lib/domain";

function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

/** One vocabulary for loan state everywhere a loan appears. */
export function LoanStatusBadge({ status, overdue, startDate }: { status: LoanStatus; overdue?: boolean; startDate?: string }) {
  if (status === "approved" && overdue) return <Badge tone="red">Overdue</Badge>;
  if (status === "approved" && startDate && startDate <= utcToday()) return <Badge tone="yellow">Out now</Badge>;
  switch (status) {
    case "pending":
      return <Badge tone="yellow">Awaiting answer</Badge>;
    case "approved":
      return <Badge tone="green">Approved</Badge>;
    case "returned":
      return <Badge tone="ink">Returned</Badge>;
    case "declined":
      return <Badge>Declined</Badge>;
    case "cancelled":
      return <Badge>Cancelled</Badge>;
  }
}
