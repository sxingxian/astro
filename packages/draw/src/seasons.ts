/**
 * Seasonal spreads (Plan 5 Part 4b): when each is open, by the person's own local day (YYYY-MM-DD).
 * Lunar New Year and Mid-Autumn come from a table (China's calendar), each date checked against two sources.
 */
export type SeasonKind = "lny" | "mid_autumn" | "new_year" | "birthday";
export const SEASON_KINDS = ["lny", "mid_autumn", "new_year", "birthday"] as const satisfies readonly SeasonKind[];

/** The positions of each spread, in picking order. */
export const SEASON_POSITIONS = {
  lny: ["spring", "summer", "autumn", "winter"],
  mid_autumn: ["fullness", "let_go", "gather"],
  new_year: ["behind", "carry", "ahead"],
  birthday: ["leaving", "gift", "lesson"]
} as const satisfies Record<SeasonKind, readonly string[]>;
export type SeasonPosition = (typeof SEASON_POSITIONS)[SeasonKind][number];

/** Lunar New Year's Day and the Mid-Autumn Festival, 2027 to 2035. Add a year only after checking it. */
const LNY = ["2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08"];
const MID_AUTUMN = ["2027-09-15", "2028-10-03", "2029-09-22", "2030-09-12", "2031-10-01", "2032-09-19", "2033-09-08", "2034-09-27", "2035-09-16"];

export interface SeasonWindow {
  kind: SeasonKind;
  key: string;
  opens: string;
  closes: string;
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const yearOf = (day: string) => Number(day.slice(0, 4));
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** "MM-DD", a real calendar day (29 Feb allowed). */
export function isBirthday(x: unknown): x is string {
  if (typeof x !== "string" || !/^\d{2}-\d{2}$/.test(x)) return false;
  const [m, d] = x.split("-").map(Number) as [number, number];
  return m >= 1 && m <= 12 && d >= 1 && d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}

/** Every window of a season that could hold `day` (this year's, and last year's for windows that cross the year). */
function windows(kind: SeasonKind, day: string, birthday: string | null): SeasonWindow[] {
  const y = yearOf(day);
  if (kind === "lny") return LNY.map((d) => ({ kind, key: `lny-${yearOf(d)}`, opens: addDays(d, -1), closes: addDays(d, 14) }));
  if (kind === "mid_autumn") return MID_AUTUMN.map((d) => ({ kind, key: `mid-autumn-${yearOf(d)}`, opens: addDays(d, -7), closes: addDays(d, 1) }));
  if (kind === "new_year") return [y - 1, y].map((s) => ({ kind, key: `new-year-${s + 1}`, opens: `${s}-12-26`, closes: `${s + 1}-01-07` }));
  if (!birthday || !isBirthday(birthday)) return [];
  return [y - 1, y].map((b) => {
    const opens = birthday === "02-29" && !leap(b) ? `${b}-02-28` : `${b}-${birthday}`;
    return { kind, key: `birthday-${b}`, opens, closes: addDays(opens, 6) };
  });
}

/** The seasons open on this local day, in a fixed order. */
export function openSeasons(day: string, birthday: string | null): SeasonWindow[] {
  return SEASON_KINDS.flatMap((k) => windows(k, day, birthday).filter((w) => w.opens <= day && day <= w.closes));
}

/** The window open now, or the next one, for the portal. Null for the birthday (each person's own) and past the table. */
export function nextOpen(kind: SeasonKind, day: string): { opens: string; closes: string } | null {
  if (kind === "birthday") return null;
  const next = [...windows(kind, day, null), ...(kind === "new_year" ? windows(kind, `${yearOf(day) + 1}-01-01`, null) : [])].find((w) => day <= w.closes);
  return next ? { opens: next.opens, closes: next.closes } : null;
}

/** The season a key belongs to (`lny-2027` → `lny`), or null. */
export function seasonOf(key: string): SeasonKind | null {
  const m = /^(lny|mid-autumn|new-year|birthday)-\d{4}$/.exec(key);
  return m ? (m[1]!.replace("-", "_") as SeasonKind) : null;
}
