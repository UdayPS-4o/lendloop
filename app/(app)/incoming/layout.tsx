import type { Metadata } from "next";

export const metadata: Metadata = { title: "Incoming requests" };

export default function IncomingLayout({ children }: LayoutProps<"/incoming">) {
  return children;
}
