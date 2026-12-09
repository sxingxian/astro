/**
 * The chart rules Astro uses (owner decision, 9 Dec 2026). Schools disagree on each; Astro picks one and never
 * changes it silently. Every saved chart records this string, so a chart cast under other rules is refused.
 *
 * - The year changes at Lunar New Year (正月初一), not Li Chun.
 * - Births 23:00–24:00 take the next day's 子 hour.
 * - A leap month: days 1–15 count as the month it repeats, day 16 onward as the next month.
 * - Sun time: the clock time is corrected to the sun at the birth city before the hour is chosen.
 */
export const RULES = "lny/next-day-zi/leap-15/sun-time" as const;

/** The engine Astro casts charts with. A new version must leave every golden chart unchanged. */
export const ENGINE = "iztro@2.5.8";
