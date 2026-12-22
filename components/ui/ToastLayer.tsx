"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useSonner } from "sonner";

/**
 * Keeps toasts readable while a <dialog> is open. A modal dialog sits in the
 * browser's top layer, above any z-index, so a "that didn't work" toast would
 * otherwise appear behind its backdrop. A popover joins the same layer, and
 * showing it again puts it back on top.
 */
export function ToastLayer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { toasts } = useSonner();
  const newest = toasts[0]?.id;

  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return; // Older browsers: plain toasts, as before.
    const isOpen = el.matches(":popover-open");
    if (isOpen && !document.querySelector("dialog[open]")) return;
    if (isOpen) el.hidePopover();
    el.showPopover();
  }, [newest]);

  return (
    <div ref={ref} popover="manual" className="inset-auto m-0 overflow-visible border-0 bg-transparent p-0">
      {children}
    </div>
  );
}
