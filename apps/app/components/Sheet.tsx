"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "./CopyProvider";

/**
 * A titled popup: a sheet from the bottom on a phone, a centred box on wider screens (as the reviews sheet). Native
 * <dialog>, so focus stays inside, Escape closes it and the page behind can't be used.
 */
export function Sheet({ id, title, open, onClose, children }: { id: string; title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={`${id}-h`} onClose={onClose} className="m-auto mb-0 max-h-[100dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl border-t border-accent/30 bg-[#0E1424] p-0 text-moon backdrop:bg-night/70 sm:mb-auto sm:rounded-3xl sm:border">
      <div className="flex flex-col gap-4 px-5 pb-7 pt-3">
        <span aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-accent/35 sm:hidden" />
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${id}-h`} className="m-0 font-display text-2xl font-medium">{title}</h2>
          <button type="button" aria-label={t("app.log.close")} onClick={onClose} className="flex size-11 flex-none items-center justify-center rounded-xl text-haze">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  );
}
