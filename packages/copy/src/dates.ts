/**
 * The one way a date is shown, in the app and in emails (owner, 28 Nov): "01 Jan 2016", or in Chinese
 * "2016年1月1日". Built here rather than by the browser, so no language setting changes it.
 */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
type Lang = "en" | "zh";
const WEEKDAYS: Record<string, string> = { Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday" };
const WEEKDAYS_ZH: Record<string, string> = { Sun: "星期日", Mon: "星期一", Tue: "星期二", Wed: "星期三", Thu: "星期四", Fri: "星期五", Sat: "星期六" };
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const zoned = (d: Date, timeZone: string) => {
  const read = (tz: string) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", weekday: "short" }).formatToParts(d).map((p) => [p.type, p.value]));
  try {
    return read(timeZone);
  } catch {
    return read("UTC"); // an unknown time zone
  }
};

const show = (year: string, month: number, day: number, locale: Lang) =>
  locale === "zh" ? `${year}年${month}月${day}日` : `${String(day).padStart(2, "0")} ${MONTHS[month - 1] ?? ""} ${year}`;

/** A calendar day ("2016-01-01") as it is, or a moment (Date or ISO time) on its day in `timeZone`. "" if broken. */
export function formatDate(value: string | Date, timeZone = "UTC", locale: Lang = "en"): string {
  const day = typeof value === "string" ? DAY.exec(value) : null;
  if (day) return show(day[1]!, Number(day[2]), Number(day[3]), locale);
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const p = zoned(d, timeZone);
  return show(String(p.year), Number(p.month), Number(p.day), locale);
}

/** "Saturday" (or "星期六"): the day of the week of a moment, in `timeZone`. Short: "Sat" (or "周六"). */
export function weekdayOf(d: Date, timeZone = "UTC", locale: Lang = "en", short = false): string {
  const w = String(zoned(d, timeZone).weekday);
  const name = (locale === "zh" ? WEEKDAYS_ZH : WEEKDAYS)[w] ?? "";
  return !short || !name ? name : locale === "zh" ? `周${name.slice(2)}` : w;
}

/** A month ("2026-11") as "Nov 2026" (or "2026年11月"), the same way formatDate shows months. "" if broken. */
export function formatMonth(month: string, locale: Lang = "en"): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return "";
  return locale === "zh" ? `${m[1]}年${Number(m[2])}月` : `${MONTHS[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}
