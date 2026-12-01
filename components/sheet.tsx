"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/**
 * Slide-over drawer on the native <dialog> element: focus is trapped, Escape closes it,
 * and clicking the dimmed area closes it. No library needed.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId(); // two sheets can be mounted on one page, so ids must not collide

  // When our own code closes the dialog, the browser still fires a "close" event a moment later.
  // That event must not be mistaken for the user closing it, or it would shut a drawer that was reopened meanwhile.
  const closedByUs = useRef(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) {
      closedByUs.current = true;
      d.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (closedByUs.current) {
          closedByUs.current = false;
          return;
        }
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby={titleId}
      className="sheet m-0 ml-auto h-dvh max-h-none w-full max-w-[420px] overflow-y-auto overscroll-contain bg-paper p-0 text-ink backdrop:bg-black/55"
    >
      <header className="flex items-start justify-between gap-4 border-b-2 border-dashed border-rule px-5 py-4">
        <div>
          <h2 id={titleId} className="text-[20px] font-bold leading-tight tracking-tight">
            {title}
          </h2>
          {description && <p className="num mt-0.5 text-[13px] text-ink-muted">{description}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-2 -mt-1 grid size-11 place-items-center rounded-card text-ink-muted transition-colors duration-150 hover:bg-paper-2 hover:text-ink"
        >
          <X className="size-5" strokeWidth={1.6} aria-hidden />
        </button>
      </header>
      <div className="px-5 py-5">{open ? children : null}</div>
    </dialog>
  );
}
