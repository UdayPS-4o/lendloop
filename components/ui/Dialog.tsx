"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/** Native <dialog>: focus trapping, Esc and top layer for free. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[calc(100dvh-2rem)] border-[3px] border-ink bg-panel p-0 text-ink shadow-[var(--shadow-hard-lg)] backdrop:bg-ink/55 ${wide ? "w-[min(720px,calc(100vw-1.5rem))]" : "w-[min(560px,calc(100vw-1.5rem))]"}`}
    >
      <div className="plank sticky top-0 z-10 flex items-center justify-between px-5 py-3">
        <h2 className="font-stencil text-2xl font-black uppercase tracking-[0.04em] text-tag">{title}</h2>
        <button onClick={onClose} className="p-1 text-manila hover:text-tag" aria-label="Close">
          <X size={20} strokeWidth={2.5} />
        </button>
      </div>
      <div className="px-5 py-5">{children}</div>
    </dialog>
  );
}
