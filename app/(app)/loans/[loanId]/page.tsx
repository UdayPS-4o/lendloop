import type { Metadata } from "next";
import type { Id } from "@/convex/_generated/dataModel";
import { LoanDetail } from "./LoanDetail";

export const metadata: Metadata = { title: "Loan" };

export default async function LoanPage({ params }: PageProps<"/loans/[loanId]">) {
  const { loanId } = await params;
  return <LoanDetail loanId={loanId as Id<"loans">} />;
}
