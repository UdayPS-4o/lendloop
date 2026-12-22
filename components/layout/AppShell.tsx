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

  // Once per signed-in session: creates the record on a first visit, and picks up a
  // changed name, photo or admin grant on later ones. Deliberately not re-run when
  // `me` turns null, because that also happens right after someone deletes their account.
  useEffect(() => {
    if (!isAuthenticated) started.current = false;
    if (!isAuthenticated || started.current) return;
    started.current = true;
    ensure().catch(() => (started.current = false));
  }, [isAuthenticated, ensure]);

  const member = me?.status === "active";
  const isAdmin = member && me.role === "admin";
  const open = OPEN_TO_EVERYONE.some((p) => path.startsWith(p));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-[#efefec] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-4 px-4 sm:px-6">
          <Wordmark href={member ? "/board" : "/"} name={community?.name} className="min-w-0" />
          {member && <DesktopNav isAdmin={!!isAdmin} />}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {me?.trustedLender && (
              <span className="hidden h-6 items-center gap-1.5 rounded-full bg-moss px-2.5 text-xs font-medium text-shop-deep lg:inline-flex">
                <ShieldCheck size={13} /> Trusted lender
              </span>
            )}
            {isAdmin && <AdminChip className="md:hidden" />}
            <Link href="/settings" className="hidden size-9 place-items-center rounded-lg text-ink-soft hover:bg-manila hover:text-ink md:grid" aria-label="Settings" title="Settings">
              <Settings size={19} strokeWidth={1.8} />
            </Link>
            <UserButton appearance={{ elements: { avatarBox: "size-8" } }} />
          </div>
        </div>
      </header>

      <main className="flex-1 pb-24 md:pb-0">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 sm:py-10">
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
  { href: "/listings", label: "My listings", short: "Listings", icon: Wrench },
  { href: "/requests", label: "My requests", short: "Requests", icon: ArrowLeftRight, badge: "borrowing" as const },
  { href: "/incoming", label: "Incoming requests", short: "Incoming", icon: Hammer, badge: "lending" as const },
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
    <nav className="ml-3 hidden shrink-0 items-center gap-0.5 whitespace-nowrap md:flex" aria-label="Main">
      {LINKS.map((item) => {
        const active = isActive(path, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium no-underline transition-colors",
              active ? "bg-manila text-ink" : "text-ink-faint hover:bg-manila hover:text-ink",
            )}
          >
            {/* Full names need the width of a laptop; tablets get the phone's short ones. */}
            <span className="lg:hidden">{item.short}</span>
            <span className="hidden lg:inline">{item.label}</span>
            {item.badge && <Count n={counts[item.badge]} />}
          </Link>
        );
      })}
      {isAdmin && <AdminChip />}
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
        "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium no-underline transition-colors",
        active ? "bg-manila text-ink" : "text-ink-faint hover:bg-manila hover:text-ink",
        className,
      )}
    >
      Admin
      <Count n={n} />
    </Link>
  );
}

/** Thumb-reach navigation on phones: a plain bar along the bottom. */
function MobileNav() {
  const path = usePathname();
  const counts = useCounts();
  const items = [...LINKS, { href: "/settings", label: "You", short: "You", icon: UserRound }];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#efefec] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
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
                className={cn("relative flex h-16 flex-col items-center justify-center gap-1 no-underline", active ? "text-accent" : "text-ink-faint")}
              >
                <Icon size={21} strokeWidth={active ? 2 : 1.75} aria-hidden />
                <span className="text-[11px] font-medium">{item.short}</span>
                {badge ? <Count n={badge} className="absolute right-[calc(50%-22px)] top-1.5" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
