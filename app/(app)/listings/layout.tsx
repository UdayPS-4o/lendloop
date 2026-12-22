import type { Metadata } from "next";

export const metadata: Metadata = { title: "My listings" };

export default function ListingsLayout({ children }: LayoutProps<"/listings">) {
  return children;
}
