/**
 * The chart rules Astro uses (owner decision, 9 Dec 2026). Schools disagree on each; Astro picks one and never
 * changes it silently. Every saved chart records this string.
 *
 * - The year changes at Lunar New Year (正月初一), not Li Chun.
 * - Births 23:00–24:00 take the next day's 子 hour.
 * - A leap month: days 1–15 count as the month it repeats, day 16 onward as the next month.
 * - Sun time: the clock time is corrected to the sun at the birth city before the hour is chosen.
 * - ref-1 (owner, 21 Dec 2026: "exactly like the reference app"): Astro's own brightness table, and 辛 years put
 *   天魁 in 寅 and 天钺 in 午. See `reference.ts`.
 */
export const RULES = "lny/next-day-zi/leap-15/sun-time/ref-1" as const;

/** Rules strings of charts saved before: still accepted, and brought up to `RULES` whenever they're read. */
export const OLD_RULES = ["lny/next-day-zi/leap-15/sun-time"] as const;

export type Rules = typeof RULES | (typeof OLD_RULES)[number];

/** The engine Astro casts charts with. A new version must leave every golden chart unchanged. */
export const ENGINE = "iztro@2.5.8";
