import type { Metadata } from "next";
import { ControlRoom } from "@/components/admin/ControlRoom";

export const metadata: Metadata = { title: "Automation" };

export default function AdminPage() {
  return <ControlRoom />;
}
