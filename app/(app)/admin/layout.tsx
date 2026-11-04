"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "Control room" },
  { href: "/admin/loans", label: "All loans" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/audit", label: "Audit log" },
];

/**
 * UX guard only. Every admin query/mutation re-checks the role in Convex
 * (adminQuery/adminMutation + policy), so hiding this page is not the control.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const path = usePathname();
  if (me === undefined) return null;
  if (me?.role !== "admin") {
    return <EmptyState title="Admins only" body="This area is for the people who run the board. If you think you should have access, ask an existing admin." />;
  }
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center gap-1 border-b border-line">
        <span className="stamp mr-3 rounded bg-ink px-1.5 py-0.5 text-panel">Admin</span>
        {TABS.map((t) => {
          const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "border-shop text-ink" : "border-transparent text-ink-soft hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
      {children}
    </>
  );
}
