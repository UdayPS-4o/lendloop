"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { Wordmark } from "./Wordmark";

/**
 * Signed-in chrome. Also makes sure the Convex user record exists before any
 * page queries run (first sign-in creates it from the verified JWT).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const ensure = useMutation(api.users.ensureCurrent);
  const started = useRef(false);

  useEffect(() => {
    if (isAuthenticated && me === null && !started.current) {
      started.current = true;
      void ensure().finally(() => (started.current = false));
    }
  }, [isAuthenticated, me, ensure]);

  const ready = isAuthenticated && me;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-board/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5">
          <Wordmark href="/board" />
          {ready && <Nav isAdmin={me.role === "admin"} />}
          <div className="ml-auto flex items-center gap-3">
            {me?.trustedLender && (
              <span className="hidden items-center gap-1 text-xs font-semibold text-shop sm:inline-flex">
                <ShieldCheck size={14} /> Trusted lender
              </span>
            )}
            <UserButton />
          </div>
        </div>
        {ready && <MobileNav isAdmin={me.role === "admin"} />}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        {isLoading || !ready ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-64" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}

const LINKS = [
  { href: "/board", label: "Board" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming", badge: "incoming" as const },
];

function useNavItems(isAdmin: boolean) {
  const counts = useQuery(api.loans.counts);
  const items = LINKS.map((l) => ({ ...l, count: l.badge ? counts?.incomingPending : undefined }));
  return isAdmin ? [...items, { href: "/admin", label: "Admin", count: undefined }] : items;
}

function Nav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items = useNavItems(isAdmin);
  return (
    <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
      {items.map((item) => {
        const active = path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "text-ink" : "text-ink-soft hover:text-ink",
            )}
          >
            {item.label}
            {!!item.count && (
              <span className="ml-1.5 rounded-full bg-tag px-1.5 py-px text-[11px] font-bold text-ink">{item.count}</span>
            )}
            {active && <span className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-shop" />}
          </Link>
        );
      })}
    </nav>
  );
}

function MobileNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items = useNavItems(isAdmin);
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden" aria-label="Main">
      {items.map((item) => {
        const active = path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn("shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium", active ? "bg-ink text-panel" : "text-ink-soft")}
          >
            {item.label}
            {!!item.count && <span className="ml-1 font-bold">· {item.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
