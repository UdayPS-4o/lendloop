import type { Metadata } from "next";

export const metadata: Metadata = { title: "Board" };

export default function BoardLayout({ children }: LayoutProps<"/board">) {
  return children;
}
