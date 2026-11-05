"use client";

import { Badge } from "@/components/ui/Badge";
import type { LoanStatus } from "@/convex/lib/domain";
import { communityToday, useCommunity } from "@/lib/community";

/** One vocabulary for loan state everywhere a loan appears. */
export function LoanStatusBadge({ status, overdue, startDate }: { status: LoanStatus; overdue?: boolean; startDate?: string }) {
  const community = useCommunity();
  const today = communityToday(community?.timeZone);
  if (status === "approved" && overdue) return <Badge tone="red">Overdue</Badge>;
  if (status === "approved" && startDate && startDate <= today) return <Badge tone="yellow">Out now</Badge>;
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
