import { formatDate, weekdayOf } from "@astro/copy/dates";
import type { Locale } from "@astro/copy";
export type DayPart = "morning" | "afternoon" | "evening";
const partOf = (hour: number): DayPart => (hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening");

/** The part of the day and "Friday · 27 Nov 2026" (or "星期五 · 2026年11月27日"), in `timeZone` (or the runtime's own zone when null). */
export function localGreeting(timeZone: string | null, now: Date = new Date(), locale: Locale = "en"): { part: DayPart; day: string } {
  const opts = timeZone ? { timeZone } : {};
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", ...opts }).format(now));
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  return { part: partOf(hour), day: `${weekdayOf(now, zone, locale)} · ${formatDate(now, zone, locale)}` };
}
