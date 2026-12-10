"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";

/** Phones get a sheet from the bottom of the screen; wider screens a panel under the field. */
const PHONE = "(max-width: 639px)";

/**
 * The glass panel behind the date and time pickers. On phones it's a sheet over a dimmed screen (a native <dialog>, so
 * nothing on the page can clip it and focus stays inside); elsewhere it opens under the field. Escape, a tap outside or
 * the dimmed screen closes it.
 */
export function PickerPanel({ open, onClose, wrap, labelledBy, onKeyDown, children }: { open: boolean; onClose: () => void; wrap: RefObject<HTMLDivElement | null>; labelledBy: string; onKeyDown?: (e: KeyboardEvent) => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const sheet = open && window.matchMedia(PHONE).matches;

  useEffect(() => {
    if (!open) return;
    const phone = window.matchMedia(PHONE).matches;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !panel.current?.contains(t)) onClose();
    };
    document.addEventListener("pointerdown", away);
    const root = document.documentElement;
    const before = root.style.overflow;
    if (phone) root.style.overflow = "hidden"; // the page doesn't scroll under the sheet
    return () => {
      document.removeEventListener("pointerdown", away);
      root.style.overflow = before;
    };
  }, [open, onClose, wrap]);

  if (!open) return null;
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") return (e.preventDefault(), e.stopPropagation(), onClose());
    onKeyDown?.(e);
  };
  if (!sheet) {
    return (
      <div ref={panel} role="dialog" aria-labelledby={labelledBy} onKeyDown={keys} className="glass-panel picker-pop absolute left-0 top-full z-30 mt-2 w-[320px] max-w-[calc(100vw-2rem)] p-3">
        {children}
      </div>
    );
  }
  return <SheetDialog onClose={onClose} labelledBy={labelledBy} onKeyDown={keys} panel={panel}>{children}</SheetDialog>;
}

function SheetDialog({ onClose, labelledBy, onKeyDown, panel, children }: { onClose: () => void; labelledBy: string; onKeyDown: (e: KeyboardEvent) => void; panel: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-none w-full max-w-none bg-transparent p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-moon backdrop:bg-night/55"
    >
      <div ref={panel} onKeyDown={onKeyDown} className="glass-panel picker-sheet mx-auto w-full max-w-[420px] px-3 pb-3 pt-2">
        <div aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full bg-moon/35" />
        {children}
      </div>
    </dialog>
  );
}

/** The field that opens a picker: an icon, the chosen value (or a prompt) and a chevron. */
export function PickerField({ id, label, hideLabel, shown, placeholder, open, onToggle, icon, button }: { id: string; label: string; hideLabel?: boolean; shown: string; placeholder: string; open: boolean; onToggle: () => void; icon: ReactNode; button: RefObject<HTMLButtonElement | null> }) {
  return (
    <>
      <span id={`${id}-label`} className={hideLabel ? "sr-only" : "text-sm font-semibold text-haze"}>{label}</span>
      <button ref={button} id={id} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${shown || placeholder}`} onClick={onToggle} className={`input flex items-center gap-2.5 px-4 text-left ${open ? "border-accent" : ""}`}>
        <span aria-hidden="true" className="flex-none text-accent">{icon}</span>
        <span className={`min-w-0 flex-1 truncate ${shown ? "" : "text-muted"}`}>{shown || placeholder}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className={`flex-none text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </>
  );
}
