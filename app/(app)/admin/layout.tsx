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
      <nav className="mb-8 flex items-stretch overflow-x-auto border-[2.5px] border-ink bg-ink shadow-[var(--shadow-hard)]" aria-label="Admin">
        <span className="stamp flex shrink-0 items-center bg-tag px-3 text-ink">Admin</span>
        {TABS.map((t) => {
          const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
          const n = t.badge ? attention?.[t.badge] : undefined;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 border-l-2 border-ink px-3.5 py-2.5 text-[13px] font-bold uppercase tracking-[0.05em]",
                active ? "bg-manila text-ink" : "text-manila hover:text-tag",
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
