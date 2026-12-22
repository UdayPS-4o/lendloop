"use client";

import { useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { type ListingTarget, RemoveListingDialog } from "@/components/admin/Moderation";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { Button } from "@/components/ui/Button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS } from "@/convex/lib/domain";
import { timeAgo } from "@/lib/utils";

export default function AdminListingsPage() {
  const listings = useQuery(api.admin.listings);
  const [target, setTarget] = useState<ListingTarget | null>(null);

  return (
    <>
      <PageHeader eyebrow={listings ? `${listings.length} on the board` : "Moderation"} title="Listings" />
      {listings === undefined ? (
        <Skeleton className="h-64" />
      ) : listings.length === 0 ? (
        <EmptyState title="No active listings" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {listings.map((t) => (
            <li key={t._id} className="sheet flex gap-4 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-manila-deep">
                <CategoryIcon category={t.category} size={20} strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <Link href={`/tools/${t._id}`} className="wrap-anywhere text-xl font-semibold leading-tight hover:underline">
                  {t.name}
                </Link>
                <p className="mt-0.5 line-clamp-2 text-[14px] text-ink-soft">{t.description}</p>
                <p className="stamp mt-2 inline-flex flex-wrap items-center gap-1 text-[10px] text-ink-faint">
                  {CATEGORY_LABELS[t.category]} · {t.lender}
                  {t.lenderTrusted && <ShieldCheck size={12} className="text-shop" />} · listed {timeAgo(t.createdAt)}
                </p>
              </div>
              <Button size="sm" variant="danger" className="self-start" onClick={() => setTarget(t)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <RemoveListingDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
