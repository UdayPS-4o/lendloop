import type { Metadata } from "next";

export const metadata: Metadata = { title: "All loans" };

export default function AdminLoansLayout({ children }: LayoutProps<"/admin/loans">) {
  return children;
}
