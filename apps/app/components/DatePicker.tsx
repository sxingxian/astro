"use client";

import { formatDate, formatMonth, MONTHS, weekdayOf } from "@astro/copy/dates";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocale, useT } from "./CopyProvider";
import { PickerField, PickerPanel } from "./PickerPanel";
import { addDays, addMonths, clampDay, monthGrid, shiftMonth } from "@/lib/date-field";

const WEEK = { en: ["S", "M", "T", "W", "T", "F", "S"], zh: ["日", "一", "二", "三", "四", "五", "六"] } as const;
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const CHEVRON = { left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7" };

/**
 * A date field that opens a glass calendar (liquid glass, 10 Dec). It shows the date the app's one way ("12 Oct 1992",
 * 1992年10月12日), whatever the browser's language. The month name opens a month and year view, so a birth date decades
 * back is three taps. Days run from `min` to `max` ("YYYY-MM-DD"); arrow keys move a day or a week, Page Up and Page
 * Down a month (with Shift, a year), Escape closes. With no value yet it opens on the year view.
 */
export function DatePicker({ id, label, hideLabel, value, onChange, min, max, shortcuts }: { id: string; label: string; hideLabel?: boolean; value: string; onChange: (v: string) => void; min: string; max: string; shortcuts?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [years, setYears] = useState(false);
  const [focus, setFocus] = useState(value || max);
  const month = focus.slice(0, 7);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const yearList = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus()); // after the phone sheet has gone: the page is inert under it
  }, []);
  useEffect(() => {
    if (open && !years) wrap.current?.ownerDocument.querySelector<HTMLButtonElement>(`[data-picker="${id}"] [data-day="${focus}"]`)?.focus();
  }, [open, years, focus, id]);
  useEffect(() => {
    if (open && years) yearList.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ block: "center" });
  }, [open, years]);

  const pick = (d: string) => {
    onChange(d);
    close();
  };
  const toggle = () => {
    setFocus(value || max);
    setYears(!value);
    setOpen((o) => !o);
  };
  const keys = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).dataset.day) return;
    const step = STEP[e.key];
    const months = e.key === "PageUp" ? -1 : e.key === "PageDown" ? 1 : 0;
    if (!step && !months) return;
    e.preventDefault();
    setFocus(clampDay(step ? addDays(focus, step) : shiftMonth(focus, months * (e.shiftKey ? 12 : 1)), min, max));
  };
  const goMonth = (n: number) => setFocus(clampDay(shiftMonth(focus, n), min, max));
  const spoken = (d: string) => `${weekdayOf(new Date(`${d}T12:00:00Z`), "UTC", locale)}, ${formatDate(d, "UTC", locale)}`;
  const yearsBack = Array.from({ length: Number(max.slice(0, 4)) - Number(min.slice(0, 4)) + 1 }, (_, i) => Number(max.slice(0, 4)) - i);
  const year = Number(month.slice(0, 4));
  const monthName = (i: number) => (locale === "zh" ? `${i + 1}月` : MONTHS[i]);
  const yesterday = addDays(max, -1);
  const arrow = (dir: "left" | "right", n: number, name: string) => {
    const blocked = n < 0 ? addMonths(month, -1) < min.slice(0, 7) : addMonths(month, 1) > max.slice(0, 7);
    return (
      <button type="button" className="glass glass-circle" aria-label={name} disabled={blocked} onClick={() => goMonth(n)}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={CHEVRON[dir]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    );
  };

  return (
    <div ref={wrap} data-picker={id} className="relative flex min-w-0 flex-col gap-2">
      <PickerField
        id={id}
        label={label}
        hideLabel={hideLabel}
        shown={value ? formatDate(value, "UTC", locale) : ""}
        placeholder={t("app.picker.choose_date")}
        open={open}
        onToggle={toggle}
        button={button}
        icon={<svg width="18" height="18" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
      />
      <PickerPanel open={open} onClose={close} wrap={wrap} labelledBy={`${id}-label`} onKeyDown={keys}>
        <div data-picker={id}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <button type="button" aria-expanded={years} aria-label={`${t("app.picker.month_year")}: ${formatMonth(month, locale)}`} onClick={() => setYears((y) => !y)} className={`${years ? "glass-tint" : "glass-lens"} inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold`}>
              <span aria-live="polite">{formatMonth(month, locale)}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className={years ? "rotate-180" : ""}><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            {years ? null : (
              <span className="flex gap-1.5">
                {arrow("left", -1, t("app.picker.prev_month"))}
                {arrow("right", 1, t("app.picker.next_month"))}
              </span>
            )}
          </div>

          {years ? (
            <div>
              <div role="group" aria-label={t("app.picker.month")} className="grid grid-cols-4 gap-1.5">
                {MONTHS.map((_, i) => {
                  const m = `${year}-${String(i + 1).padStart(2, "0")}`;
                  const off = m < min.slice(0, 7) || m > max.slice(0, 7);
                  return (
                    <button key={m} type="button" disabled={off} aria-pressed={m === month} onClick={() => (goMonth(i + 1 - Number(month.slice(5))), setYears(false))} className={`min-h-11 rounded-full text-sm disabled:opacity-30 ${m === month ? "glass-lens font-semibold" : "text-moon"}`}>
                      {monthName(i)}
                    </button>
                  );
                })}
              </div>
              <div ref={yearList} role="group" aria-label={t("app.picker.year")} className="mt-2 grid max-h-44 grid-cols-4 gap-1.5 overflow-y-auto border-t border-moon/10 pt-2 [scrollbar-width:thin]">
                {yearsBack.map((y) => (
                  <button key={y} type="button" aria-pressed={y === year} onClick={() => setFocus(clampDay(shiftMonth(focus, (y - year) * 12), min, max))} className={`min-h-11 rounded-full text-sm ${y === year ? "glass-lens font-semibold text-moon" : "text-haze"}`}>
                    {locale === "zh" ? `${y}年` : y}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div aria-hidden="true" className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted">
                {WEEK[locale].map((w, i) => <span key={i} className="py-1">{w}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5 text-center text-[15px]">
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
                      className={`mx-auto flex size-10 items-center justify-center rounded-full disabled:opacity-25 ${d === value ? "glass-tint font-semibold" : d === max ? "text-accent ring-1 ring-accent/50" : "text-moon"}`}
                    >
                      {Number(d.slice(8))}
                    </button>
                  ) : (
                    <span key={`pad-${i}`} />
                  )
                )}
              </div>
            </>
          )}

          {shortcuts && !years ? (
            <div className="mt-2 flex gap-2 border-t border-moon/10 pt-2">
              <button type="button" className="min-h-10 rounded-full px-3 text-sm font-semibold text-accent" onClick={() => pick(max)}>{t("app.picker.today")}</button>
              {yesterday >= min ? <button type="button" className="min-h-10 rounded-full px-3 text-sm text-haze" onClick={() => pick(yesterday)}>{t("app.picker.yesterday")}</button> : null}
            </div>
          ) : null}
        </div>
      </PickerPanel>
    </div>
  );
}
