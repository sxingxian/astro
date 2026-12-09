// Writes test/golden.json: the frozen charts. Rerun only on purpose (pnpm exec tsx scripts/golden.ts) and review every change.
import { writeFileSync } from "node:fs";
import { castChart } from "../src/engine.ts";
type Case = { date: string; hour: number; calcAs: "male" | "female"; why: string };
const cases: Case[] = [
  { date: "1992-08-16", hour: 7, calcAs: "female", why: "the mockup chart" },
  { date: "2020-11-14", hour: 12, calcAs: "female", why: "23:00–24:00 on the eve of a lunar month" },
  { date: "2024-06-05", hour: 12, calcAs: "male", why: "23:00–24:00 on the eve of a lunar month" },
  { date: "1999-12-31", hour: 12, calcAs: "female", why: "23:00–24:00 on the last day of a solar year" },
  { date: "2020-06-01", hour: 5, calcAs: "male", why: "leap 4th month, day 10 (counts as the 4th month)" },
  { date: "2020-06-11", hour: 5, calcAs: "female", why: "leap 4th month, day 20 (counts as the 5th month)" },
  { date: "2023-03-26", hour: 3, calcAs: "male", why: "leap 2nd month, day 5" },
  { date: "2023-04-08", hour: 9, calcAs: "female", why: "leap 2nd month, day 18" },
  { date: "2021-02-08", hour: 4, calcAs: "male", why: "after Li Chun, before Lunar New Year (still 庚子)" },
  { date: "2021-02-12", hour: 4, calcAs: "male", why: "Lunar New Year's Day (辛丑)" },
  { date: "1975-06-01", hour: 6, calcAs: "female", why: "Singapore on UTC+7:30" },
  { date: "1981-12-31", hour: 0, calcAs: "male", why: "last day of UTC+7:30 in Singapore" },
  { date: "1982-01-01", hour: 0, calcAs: "male", why: "first day of UTC+8 in Singapore" },
  { date: "1900-02-01", hour: 1, calcAs: "male", why: "earliest date accepted" },
  { date: "2000-01-01", hour: 0, calcAs: "female", why: "早子 hour" }
];
let seed = 2026;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const lifeSeen = new Set<string>(); const bureauSeen = new Set<string>();
for (const c of cases) { const ch = castChart(c.date, c.hour, c.calcAs); lifeSeen.add(ch.lifeBranch); bureauSeen.add(ch.bureau); }
while (lifeSeen.size < 12 || bureauSeen.size < 5 || cases.length < 36) {
  const t = Date.UTC(1930, 0, 1) + Math.floor(rnd() * 95 * 365.25) * 86400000;
  const date = new Date(t).toISOString().slice(0, 10); const hour = Math.floor(rnd() * 12); const calcAs = rnd() < 0.5 ? "male" : "female";
  const ch = castChart(date, hour, calcAs);
  if (cases.length >= 36 && lifeSeen.has(ch.lifeBranch) && bureauSeen.has(ch.bureau)) continue;
  if (cases.length < 36 || !lifeSeen.has(ch.lifeBranch) || !bureauSeen.has(ch.bureau)) {
    cases.push({ date, hour, calcAs, why: `spread: Life in ${ch.lifeBranch}, ${ch.bureau}` });
    lifeSeen.add(ch.lifeBranch); bureauSeen.add(ch.bureau);
  }
}
const out = cases.map((c) => ({ ...c, chart: castChart(c.date, c.hour, c.calcAs) }));
writeFileSync(new URL("../test/golden.json", import.meta.url), "[\n" + out.map((o) => JSON.stringify(o)).join(",\n") + "\n]\n");
console.log(out.length, [...lifeSeen].length, [...bureauSeen].length);
