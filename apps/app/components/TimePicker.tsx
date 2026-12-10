"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "./CopyProvider";
import { PickerField, PickerPanel } from "./PickerPanel";

const ROW = 40; // px per wheel row; five rows show, the middle one is chosen
const pad = (n: number) => String(n).padStart(2, "0");
const KEYS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };

/** "HH:MM" → [hour, minute], or null when it isn't a 24-hour time. */
export function parseTime(v: string): [number, number] | null {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? [h, min] : null;
}

/**
 * One wheel: it scrolls and snaps like a phone's, and is a spin button for keyboards and screen readers (arrows a
 * step, Page Up and Page Down five, Home and End the ends).
 */
function Wheel({ label, count, value, onChange }: { label: string; count: number; value: number; onChange: (n: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = useRef(false); // the first move, as the wheel opens, jumps straight there

  useEffect(() => {
    const glide = shown.current && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    shown.current = true;
    // A frame later: on phones the sheet is drawn after the wheel mounts, and a wheel that isn't drawn can't scroll.
    const frame = requestAnimationFrame(() => {
      const el = list.current;
      if (el && Math.round(el.scrollTop / ROW) !== value) el.scrollTo({ top: value * ROW, behavior: glide ? "smooth" : "auto" });
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  useEffect(() => () => clearTimeout(settle.current), []);

  const scrolled = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const n = Math.min(count - 1, Math.max(0, Math.round((list.current?.scrollTop ?? 0) / ROW)));
      if (n !== value) onChange(n);
    }, 90);
  };
  const keys = (e: KeyboardEvent) => {
    const step = KEYS[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? count - 1 : step === undefined ? null : Math.min(count - 1, Math.max(0, value + step));
    if (to === null) return;
    e.preventDefault();
    onChange(to);
  };

  return (
    <div role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={count - 1} aria-valuetext={pad(value)} onKeyDown={keys} className="relative rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <div ref={list} onScroll={scrolled} className="picker-wheel h-[200px] snap-y snap-mandatory overflow-y-scroll py-[80px] text-center text-[22px] tabular-nums">
        {Array.from({ length: count }, (_, i) => {
          const far = Math.min(Math.abs(i - value), 3);
          return (
            <div key={i} aria-hidden="true" onClick={() => onChange(i)} className="flex h-10 cursor-pointer snap-center items-center justify-center transition-opacity duration-150" style={{ opacity: [1, 0.55, 0.3, 0.15][far] }}>
              {pad(i)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A 24-hour time field that opens two glass wheels, hour and minute (liquid glass, 10 Dec). Turning a wheel sets the
 * time at once, so anything that follows the time (the Chart's sun-time line) moves with it; Done closes. With no
 * time yet the wheels start at 12:00, saved only on Done or a turn.
 */
export function TimePicker({ id, label, hideLabel, value, onChange }: { id: string; label: string; hideLabel?: boolean; value: string; onChange: (v: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [h, m] = parseTime(value) ?? [12, 0];
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus()); // after the phone sheet has gone: the page is inert under it
  }, []);
  useEffect(() => {
    if (open) wrap.current?.ownerDocument.querySelector<HTMLElement>(`[data-picker="${id}"] [role=spinbutton]`)?.focus();
  }, [open, id]);
  const set = (hour: number, minute: number) => onChange(`${pad(hour)}:${pad(minute)}`);

  return (
    <div ref={wrap} className="relative flex min-w-0 flex-col gap-2">
      <PickerField
        id={id}
        label={label}
        hideLabel={hideLabel}
        shown={parseTime(value) ? value : ""}
        placeholder={t("app.picker.choose_time")}
        open={open}
        onToggle={() => setOpen((o) => !o)}
        button={button}
        icon={<svg width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
      />
      <PickerPanel open={open} onClose={close} wrap={wrap} labelledBy={`${id}-label`}>
        <div data-picker={id}>
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-1">
            <div aria-hidden="true" className="glass-lens pointer-events-none absolute inset-x-0 top-[80px] h-10" />
            <Wheel label={t("app.picker.hour")} count={24} value={h} onChange={(n) => set(n, m)} />
            <span aria-hidden="true" className="relative text-[22px] text-haze">:</span>
            <Wheel label={t("app.picker.minute")} count={60} value={m} onChange={(n) => set(h, n)} />
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" className="glass-tint glass-btn min-h-11" onClick={() => (parseTime(value) ? null : set(h, m), close())}>
              {t("app.picker.done")}
            </button>
          </div>
        </div>
      </PickerPanel>
    </div>
  );
}
