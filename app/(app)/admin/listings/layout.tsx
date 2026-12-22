import type { Metadata } from "next";

export const metadata: Metadata = { title: "All listings" };

export default function AdminListingsLayout({ children }: LayoutProps<"/admin/listings">) {
  return children;
}
