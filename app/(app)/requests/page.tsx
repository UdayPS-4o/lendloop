"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanSection } from "@/components/loans/LoanCard";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.myRequests);
  return (
    <>
      <PageHeader eyebrow="Things you asked for" title="My requests" />
      {loans === undefined ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : loans.length === 0 ? (
        <EmptyState
          title="You haven't asked for anything yet"
          body="Find a tool on the board, pick your dates and send a request. You'll see its progress here."
          action={<Link href="/board" className={buttonClass("primary")}>Browse the board</Link>}
        />
      ) : (
        <div className="space-y-12">
          <LoanSection title="Overdue" hint="Please bring these back — a reminder goes out each day they're late." loans={loans.filter((l) => l.overdue)} />
          <LoanSection title="Waiting for an answer" loans={loans.filter((l) => l.status === "pending")} />
          <LoanSection title="Approved" loans={loans.filter((l) => l.status === "approved" && !l.overdue)} />
          <LoanSection title="History" loans={loans.filter((l) => l.status !== "pending" && l.status !== "approved")} />
        </div>
      )}
    </>
  );
}
