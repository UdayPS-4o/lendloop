import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";

/** Behind sign-in: nothing here belongs in a search engine. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
