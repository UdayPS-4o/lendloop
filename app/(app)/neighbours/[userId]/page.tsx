import type { Metadata } from "next";
import type { Id } from "@/convex/_generated/dataModel";
import { NeighbourProfile } from "./NeighbourProfile";

export const metadata: Metadata = { title: "Neighbour" };

export default async function NeighbourPage({ params }: PageProps<"/neighbours/[userId]">) {
  const { userId } = await params;
  return <NeighbourProfile userId={userId as Id<"users">} />;
}
