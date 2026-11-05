"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { ArrowLeftRight, Hammer, LayoutGrid, Settings, ShieldCheck, UserRound, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { MembershipGate } from "@/components/membership/MembershipGate";
import { Count } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { useCommunity } from "@/lib/community";
import { cn } from "@/lib/utils";
import { Wordmark } from "./Wordmark";

/** Pages a signed-in non-member can still use: their own account and data. */
const OPEN_TO_EVERYONE = ["/settings"];

/**
 * Signed-in chrome. Makes sure the Convex user record exists before any page
 * queries run (first sign-in creates it from the verified JWT), then lets
 * members in and shows everyone else the right door: join, wait, or why not.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const ensure = useMutation(api.users.ensureCurrent);
  const community = useCommunity();
  const path = usePathname();
  const started = useRef(false);

  useEffect(() => {
    if (isAuthenticated && me === null && !started.current) {
      started.current = true;
      void ensure().finally(() => (started.current = false));
    }
  }, [isAuthenticated, me, ensure]);

  const member = me?.status === "active";
  const isAdmin = member && me.role === "admin";
  const open = OPEN_TO_EVERYONE.some((p) => path.startsWith(p));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="plank sticky top-0 z-30">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4 sm:px-5">
          <Wordmark href={member ? "/board" : "/"} name={community?.name} className="min-w-0" />
          {member && <DesktopNav isAdmin={!!isAdmin} />}
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {me?.trustedLender && (
              <span className="hidden items-center gap-1 border-[1.5px] border-tag px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-tag lg:inline-flex">
                <ShieldCheck size={13} /> Trusted lender
              </span>
            )}
            {isAdmin && <AdminChip className="md:hidden" />}
            <Link href="/settings" className="hidden p-1 text-manila hover:text-tag md:block" aria-label="Settings" title="Settings">
              <Settings size={20} />
            </Link>
            <div className="grid size-8 place-items-center border-2 border-tag bg-tag">
              <UserButton appearance={{ elements: { avatarBox: "size-7 rounded-none" } }} />
            </div>
          </div>
        </div>
      </header>

      <main className="pegboard flex-1 pb-24 md:pb-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-5 sm:py-10">
          {isLoading || !me ? (
            <div className="space-y-4">
              <Skeleton className="h-14 w-72" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : member || open ? (
            children
          ) : (
            <MembershipGate me={me} community={community} />
          )}
        </div>
      </main>
      {member && <MobileNav />}
    </div>
  );
}

const LINKS = [
  { href: "/board", label: "Board", short: "Board", icon: LayoutGrid },
  { href: "/listings", label: "My tools", short: "My tools", icon: Wrench },
  { href: "/requests", label: "Borrowing", short: "Borrowing", icon: ArrowLeftRight, badge: "borrowing" as const },
  { href: "/incoming", label: "Lending", short: "Lending", icon: Hammer, badge: "lending" as const },
];

function useCounts() {
  const counts = useQuery(api.loans.counts);
  return {
    borrowing: counts?.unreadRequests,
    lending: counts ? counts.incomingPending + counts.unreadIncoming : undefined,
  };
}

const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

function DesktopNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const counts = useCounts();
  return (
    <nav className="hidden items-stretch self-stretch md:flex" aria-label="Main">
      {LINKS.map((item) => {
        const active = isActive(path, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center gap-1.5 px-3 text-[13px] font-bold uppercase tracking-[0.06em] transition-colors",
              active ? "bg-tag text-ink" : "text-manila hover:text-tag",
            )}
          >
            {item.label}
            {item.badge && <Count n={counts[item.badge]} />}
          </Link>
        );
      })}
      {isAdmin && <AdminChip className="ml-3 self-center" />}
    </nav>
  );
}

function AdminChip({ className }: { className?: string }) {
  const path = usePathname();
  const attention = useQuery(api.members.attention);
  const n = attention ? attention.pendingMembers + attention.openReports : undefined;
  const active = path.startsWith("/admin");
  return (
    <Link
      href="/admin/people"
      className={cn(
        "inline-flex items-center gap-1.5 border-2 px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-wider",
        active ? "border-tag bg-tag text-ink" : "border-manila/60 text-manila hover:border-tag hover:text-tag",
        className,
      )}
    >
      Admin
      <Count n={n} />
    </Link>
  );
}

/** Thumb-reach navigation on phones: a black toolbar along the bottom. */
function MobileNav() {
  const path = usePathname();
  const counts = useCounts();
  const items = [...LINKS, { href: "/settings", label: "You", short: "You", icon: UserRound }];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t-[5px] border-tag bg-ink pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Main"
    >
      <ul className="grid grid-cols-5">
        {items.map((item) => {
          const active = isActive(path, item.href);
          const Icon = item.icon;
          const badge = "badge" in item && item.badge ? counts[item.badge] : undefined;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex h-16 flex-col items-center justify-center gap-1", active ? "bg-tag text-ink" : "text-manila")}
              >
                <Icon size={21} strokeWidth={2.25} aria-hidden />
                <span className="text-[10.5px] font-bold uppercase tracking-[0.05em]">{item.short}</span>
                {badge ? <Count n={badge} className="absolute right-[calc(50%-22px)] top-1.5" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
