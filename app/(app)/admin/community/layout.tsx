import type { Metadata } from "next";

export const metadata: Metadata = { title: "Community" };

export default function AdminCommunityLayout({ children }: LayoutProps<"/admin/community">) {
  return children;
}
