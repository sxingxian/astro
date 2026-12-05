"use client";

import { formatDate, formatMonth, weekdayOf } from "@astro/copy/dates";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, addMonths, monthGrid } from "@/lib/date-field";

type Labels = { prev: string; next: string; today: string; yesterday: string };
const WEEK = { en: ["M", "T", "W", "T", "F", "S", "S"], zh: ["一", "二", "三", "四", "五", "六", "日"] } as const;
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * One date button that opens a month calendar. It shows the date the app's one way ("05 Dec 2026", 2026年12月5日),
 * whatever the browser's language, which the browser's own date field can't promise. Days run from `min` to `max`
 * ("YYYY-MM-DD"); arrow keys move a day or a week, Escape closes.
 */
export function DatePicker({ id, label, value, onChange, min, max, labels, locale }: { id: string; label: string; value: string; onChange: (v: string) => void; min: string; max: string; labels: Labels; locale: "en" | "zh" }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const [focus, setFocus] = useState(value);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const yesterday = addDays(max, -1);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus();
  }, [open, focus, month]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const pick = (d: string) => {
    onChange(d);
    close();
  };
  const toggle = () => {
    setMonth(value.slice(0, 7));
    setFocus(value);
    setOpen((o) => !o);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") return (e.preventDefault(), close());
    const step = STEP[e.key];
    if (!step || !(e.target as HTMLElement).dataset.day) return;
    e.preventDefault();
    const d = addDays(focus, step);
    if (d < min || d > max) return;
    setFocus(d);
    setMonth(d.slice(0, 7));
  };
  const spoken = (d: string) => `${weekdayOf(new Date(`${d}T12:00:00Z`), "UTC", locale)}, ${formatDate(d, "UTC", locale)}`;
  const shown = formatDate(value, "UTC", locale);
  const arrow = "flex size-9 items-center justify-center rounded-full text-haze disabled:opacity-30";

  return (
    <div ref={wrap} className="relative flex min-w-0 flex-col gap-2">
      <span id={`${id}-label`} className="text-sm text-haze">{label}</span>
      <button ref={button} id={id} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${shown}`} onClick={toggle} className={`input flex items-center gap-2 px-3 text-left ${open ? "border-accent" : ""}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="flex-none text-accent"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        <span className="truncate">{shown}</span>
      </button>
      {open ? (
        <div role="dialog" aria-labelledby={`${id}-label`} onKeyDown={keys} className="absolute left-0 top-full z-30 mt-2 w-[296px] max-w-[calc(100vw-2rem)] rounded-2xl border border-accent/35 bg-[#111A2E] p-3 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
          <div className="mb-1 flex items-center justify-between">
            <button type="button" className={arrow} aria-label={labels.prev} disabled={addMonths(month, -1) < min.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <span aria-live="polite" className="text-sm font-semibold">{formatMonth(month, locale)}</span>
            <button type="button" className={arrow} aria-label={labels.next} disabled={addMonths(month, 1) > max.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}>
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <div aria-hidden="true" className="grid grid-cols-7 text-center text-[11px] text-muted">
            {WEEK[locale].map((w, i) => <span key={i} className="py-1">{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm">
            {monthGrid(month).map((d, i) =>
              d ? (
                <button
                  key={d}
                  type="button"
                  data-day={d}
                  tabIndex={d === focus ? 0 : -1}
                  disabled={d < min || d > max}
                  aria-label={spoken(d)}
                  aria-pressed={d === value}
                  aria-current={d === max ? "date" : undefined}
                  onClick={() => pick(d)}
                  className={`mx-auto flex size-9 items-center justify-center rounded-full disabled:text-muted/40 ${d === value ? "bg-accent font-semibold text-night" : d === max ? "text-accent ring-1 ring-accent/50" : "text-moon"}`}
                >
                  {Number(d.slice(8))}
                </button>
              ) : (
                <span key={`pad-${i}`} />
              )
            )}
          </div>
          <div className="mt-2 flex gap-2 border-t border-accent/15 pt-2">
            <button type="button" className="min-h-9 rounded-full px-3 text-sm text-accent" onClick={() => pick(max)}>{labels.today}</button>
            {yesterday >= min ? <button type="button" className="min-h-9 rounded-full px-3 text-sm text-haze" onClick={() => pick(yesterday)}>{labels.yesterday}</button> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
