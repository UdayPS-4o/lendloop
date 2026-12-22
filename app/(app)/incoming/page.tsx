"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanSection } from "@/components/loans/LoanCard";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  return (
    <>
      <PageHeader eyebrow="Neighbours asking for your tools" title="Incoming requests" />
      {loans === undefined ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : loans.length === 0 ? (
        <EmptyState
          title="No requests yet"
          body="When someone asks to borrow one of your tools it lands here, and you'll get an email too."
          action={<Link href="/listings?new=1" className={buttonClass("primary")}>Lend a tool</Link>}
        />
      ) : (
        <div className="space-y-12">
          <LoanSection title="Needs your answer" loans={loans.filter((l) => l.status === "pending")} />
          <LoanSection title="Overdue" hint="The daily reminder run nudges the borrower for you." loans={loans.filter((l) => l.overdue)} />
          <LoanSection title="Out now & upcoming" loans={loans.filter((l) => l.status === "approved" && !l.overdue)} />
          <LoanSection title="History" loans={loans.filter((l) => l.status !== "pending" && l.status !== "approved")} />
        </div>
      )}
    </>
  );
}
