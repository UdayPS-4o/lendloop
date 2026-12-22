import type { Metadata } from "next";

export const metadata: Metadata = { title: "My requests" };

export default function RequestsLayout({ children }: LayoutProps<"/requests">) {
  return children;
}
