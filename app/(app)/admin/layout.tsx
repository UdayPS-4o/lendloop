"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Count } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";

type Tab = { href: string; label: string; badge?: "pendingMembers" | "openReports" };
const TABS: Tab[] = [
  { href: "/admin/people", label: "People", badge: "pendingMembers" },
  { href: "/admin/reports", label: "Reports", badge: "openReports" },
  { href: "/admin/community", label: "Community" },
  { href: "/admin/loans", label: "Loans" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/audit", label: "Audit log" },
  { href: "/admin", label: "Automation" },
];

/**
 * UX guard only. Every admin query/mutation re-checks the role in Convex
 * (adminQuery/adminMutation + policy), so hiding this page is not the control.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const isAdmin = me?.role === "admin";
  const attention = useQuery(api.members.attention, isAdmin ? {} : "skip");
  const path = usePathname();
  if (me === undefined) return null;
  if (!isAdmin) {
    return <EmptyState title="Admins only" body="This area is for the people who run the library. If you think you should have access, ask an existing admin." />;
  }
  return (
    <>
      <nav className="mb-8 flex items-center gap-1 overflow-x-auto border-b border-line pb-3" aria-label="Admin">
        <span className="mr-2 shrink-0 text-sm font-semibold">Admin</span>
        {TABS.map((t) => {
          const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
          const n = t.badge ? attention?.[t.badge] : undefined;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium no-underline transition-colors",
                active ? "bg-manila text-ink" : "text-ink-faint hover:bg-manila hover:text-ink",
              )}
            >
              {t.label}
              <Count n={n} />
            </Link>
          );
        })}
      </nav>
      {children}
    </>
  );
}
