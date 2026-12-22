import type { Metadata } from "next";

export const metadata: Metadata = { title: "Reports" };

export default function AdminReportsLayout({ children }: LayoutProps<"/admin/reports">) {
  return children;
}
