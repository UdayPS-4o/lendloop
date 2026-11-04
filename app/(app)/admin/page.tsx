import type { Metadata } from "next";
import { ControlRoom } from "@/components/admin/ControlRoom";

export const metadata: Metadata = { title: "Control room" };

export default function AdminPage() {
  return <ControlRoom />;
}
