import type { CalcAs } from "./keys.ts";
import { cityById, type City } from "./cities.ts";

/**
 * Birth details as Astro stores them (encrypted, with the chart). The city is kept for both kinds of time: a clock
 * time is corrected with it, and a real reader sees its name. No name, no address.
 */
export interface StoredBirth {
  date: { calendar: "solar"; date: string } | { calendar: "lunar"; year: number; month: number; day: number; leap: boolean };
  /** A clock time in minutes past midnight, or a two-hour period the person chose (0 早子 … 12 晚子). */
  time: { kind: "clock"; minutes: number } | { kind: "period"; hour: number };
  /** GeoNames id from the built-in list. */
  city: number;
  calcAs: CalcAs;
}

/** The engine's input for stored details, or null when the city isn't in the list. */
export function birthInput(b: StoredBirth): { date: StoredBirth["date"]; time: { kind: "clock"; minutes: number; timeZone: string; longitude: number } | { kind: "period"; hour: number }; calcAs: CalcAs; city: City } | null {
  const city = cityById(b.city);
  if (!city) return null;
  const time = b.time.kind === "clock" ? { kind: "clock" as const, minutes: b.time.minutes, timeZone: city.timeZone, longitude: city.longitude } : b.time;
  return { date: b.date, time, calcAs: b.calcAs, city };
}
