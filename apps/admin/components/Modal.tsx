"use client";

import { useEffect, useId, useRef } from "react";

/**
 * The portal's popup for adding or editing one thing: a native dialog (focus kept inside, Esc closes), the same look
 * as "Confirm it's you". The confirm-code dialog may open on top of it.
 */
export function Modal({ open, title, onClose, children, wide = false }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-labelledby={`${id}-title`} className={`panel m-auto ${wide ? "w-[min(640px,calc(100%-32px))]" : "w-[min(480px,calc(100%-32px))]"} max-h-[calc(100dvh-32px)] overflow-y-auto p-6 sm:p-7 text-moon backdrop:bg-night/75`}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <h2 id={`${id}-title`} className="serif text-[28px] leading-tight font-semibold m-0">{title}</h2>
        <button type="button" className="btn min-h-9 px-3" onClick={onClose} aria-label="Close">✕</button>
      </div>
      {open ? children : null}
    </dialog>
  );
}
