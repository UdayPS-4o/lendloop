import type { Metadata } from "next";
import type { Id } from "@/convex/_generated/dataModel";
import { ToolDetail } from "./ToolDetail";

export const metadata: Metadata = { title: "Tool" };

export default async function ToolPage({ params }: PageProps<"/tools/[toolId]">) {
  const { toolId } = await params;
  return <ToolDetail toolId={toolId as Id<"tools">} />;
}
