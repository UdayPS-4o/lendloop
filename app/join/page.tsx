import type { Metadata } from "next";
import { PublicShell } from "@/components/layout/PublicShell";
import { InviteWelcome } from "./InviteWelcome";

export const metadata: Metadata = { title: "You're invited", robots: { index: false } };

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const { code } = await searchParams;
  return (
    <PublicShell invited={typeof code === "string"}>
      <InviteWelcome code={typeof code === "string" ? code : null} />
    </PublicShell>
  );
}
