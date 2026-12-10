/** The date picker's calendar arithmetic on "YYYY-MM-DD" days and "YYYY-MM" months, kept apart so it can be tested. */

export const daysIn = (month: number, year: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The day `n` days after `day` (before, when negative). */
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The month `n` months after `month`. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
}

/** The same day of the month `n` months on, or that month's last day when it's shorter (31 Jan + 1 → 28 or 29 Feb). */
export function shiftMonth(day: string, n: number): string {
  const month = addMonths(day.slice(0, 7), n);
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(Math.min(Number(day.slice(8)), daysIn(m!, y!))).padStart(2, "0")}`;
}

/** Keeps `day` between `min` and `max` ("YYYY-MM-DD" strings compare in date order). */
export const clampDay = (day: string, min: string, max: string) => (day < min ? min : day > max ? max : day);

/** A month's days in calendar order, weeks starting on Sunday; null fills the days before the 1st. */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const lead = new Date(Date.UTC(y!, m! - 1, 1)).getUTCDay();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(m!, y!) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
}

/** The earliest day offered: 1 January ten years back, or an older saved day. */
export const earliest = (today: string, saved: string) => {
  const floor = `${Number(today.slice(0, 4)) - 10}-01-01`;
  return saved && saved < floor ? saved : floor;
};
