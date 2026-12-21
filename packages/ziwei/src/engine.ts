/**
 * Casting a chart: the only module that imports the engine (iztro). It runs in the browser only (a chart costs
 * ~24 ms of CPU, far over Workers Free's 10 ms), loaded on demand by the Chart tab and the guest monthly reading.
 */
import { astro } from "iztro";
import { getHeavenlyStemAndEarthlyBranchBySolarDate, lunar2solar, solar2lunar } from "lunar-lite";
import {
  BRANCHES, BRANCH_BY_ZH, BRIGHTNESS_BY_ZH, STEMS, BUREAU_BY_ZH, MUTAGENS, MUTAGEN_BY_ZH, PALACE_BY_ZH, STAR_BY_ZH, STEM_BY_ZH,
  AUX_STARS, MAIN_STARS, MINOR_ZH, CHANGSHENG_ZH, BOSHI_ZH, JIANGQIAN_ZH, SUIQIAN_ZH,
  type AuxStar, type Branch, type CalcAs, type MainStar, type Mutagen, type Star, type Stem,
  type MinorStar, type ChangSheng, type BoShi, type JiangQian, type SuiQian, MOVING_ZH, type MovingStar
} from "./keys.ts";
import { ENGINE, OLD_RULES } from "./rules.ts";
import { jieKongBranch, KUI_YUE, REPLACED_MINOR, withReference, xunKongBranch } from "./reference.ts";
import { sunTime, type SunTime } from "./suntime.ts";
import type { ChartPalace, StarPlacement, ZiweiChart } from "./chart.ts";

astro.config({ yearDivide: "normal", horoscopeDivide: "normal", dayDivide: "forward", ageDivide: "normal", algorithm: "default" });

export type BirthTime =
  /** A clock time (minutes past midnight) at a city: corrected to sun time. */
  | { kind: "clock"; minutes: number; timeZone: string; longitude: number }
  /** A two-hour period the person chose (0 早子 … 12 晚子): used as given. */
  | { kind: "period"; hour: number };

export type BirthDate =
  | { calendar: "solar"; date: string }
  | { calendar: "lunar"; year: number; month: number; day: number; leap: boolean };

export interface BirthInput {
  date: BirthDate;
  time: BirthTime;
  calcAs: CalcAs;
}

export class BirthInputError extends Error {}

const ymd = (s: string) => s.split("-").map(Number) as [number, number, number];
const pad = (n: number) => String(n).padStart(2, "0");

/** A lunar date → its solar date (YYYY-MM-DD). Throws if that lunar day doesn't exist (e.g. a leap month that year doesn't have). */
export function lunarToSolar(year: number, month: number, day: number, leap: boolean): string {
  if (![year, month, day].every(Number.isInteger) || year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 30) {
    throw new BirthInputError("no such lunar date");
  }
  let iso: string;
  try {
    const s = lunar2solar(`${year}-${month}-${day}`, leap);
    iso = `${s.solarYear}-${pad(s.solarMonth)}-${pad(s.solarDay)}`;
  } catch {
    throw new BirthInputError("no such lunar date");
  }
  // The converter quietly ignores a leap flag the year doesn't have, and rolls day 30 of a short month on: check the way back.
  const back = solar2lunar(iso);
  if (back.lunarYear !== year || back.lunarMonth !== month || back.lunarDay !== day || back.isLeap !== leap) {
    throw new BirthInputError("no such lunar date");
  }
  return iso;
}

/** The solar date and two-hour period the chart is cast for, after the lunar and sun-time steps. */
export function castMoment(input: BirthInput): { date: string; hour: number; sun: SunTime | null } {
  const solar = input.date.calendar === "solar" ? input.date.date : lunarToSolar(input.date.year, input.date.month, input.date.day, input.date.leap);
  if (input.time.kind === "period") {
    if (!Number.isInteger(input.time.hour) || input.time.hour < 0 || input.time.hour > 12) throw new BirthInputError("hour");
    return { date: solar, hour: input.time.hour, sun: null };
  }
  const { minutes, timeZone, longitude } = input.time;
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) throw new BirthInputError("time");
  if (!Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new BirthInputError("longitude");
  const sun = sunTime(solar, minutes, timeZone, longitude);
  return { date: sun.date, hour: sun.hour, sun };
}

interface RawStar {
  name: string;
  brightness?: string;
  mutagen?: string;
}

function star<S extends Star>(raw: RawStar, allowed: readonly S[]): StarPlacement<S> | null {
  const key = STAR_BY_ZH[raw.name];
  if (!key || !(allowed as readonly string[]).includes(key)) return null;
  return {
    star: key as S,
    brightness: raw.brightness ? (BRIGHTNESS_BY_ZH[raw.brightness] ?? null) : null,
    mutagen: raw.mutagen ? (MUTAGEN_BY_ZH[raw.mutagen] ?? null) : null
  };
}

const must = <T>(x: T | undefined, what: string): T => {
  if (x === undefined) throw new Error(`engine output: ${what}`);
  return x;
};

const BRANCH_ZH_OF = Object.fromEntries(Object.entries(BRANCH_BY_ZH).map(([zh, k]) => [k, zh])) as Record<Branch, string>;

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Casts the chart for a solar date and two-hour period (after the lunar and sun-time steps).
 *
 * 23:00–24:00 (晚子, index 12) is cast as 早子 (index 0) of the next day, so the next day's lunar month and day are
 * both used. The engine's own late-子 handling moves the day but not the month when the next day starts a lunar
 * month (found by the golden tests, 9 Dec 2026), which would break Astro's rule.
 */
export function castChart(date: string, hour: number, calcAs: CalcAs): ZiweiChart {
  return cast(date, hour, calcAs).chart;
}

type Astrolabe = ReturnType<typeof astro.bySolar>;

function cast(date: string, hour: number, calcAs: CalcAs): { a: Astrolabe; chart: ZiweiChart } {
  if (hour === 12) return cast(nextDay(date), 0, calcAs);
  const [y, m, d] = ymd(date);
  const a = astro.bySolar(`${y}-${m}-${d}`, hour, calcAs, true, "zh-CN");
  const raw = a.rawDates;
  const palaces = BRANCHES.map((): ChartPalace | null => null);
  for (const p of a.palaces) {
    const branch = must(BRANCH_BY_ZH[p.earthlyBranch], "branch");
    palaces[BRANCHES.indexOf(branch)] = {
      branch,
      stem: must(STEM_BY_ZH[p.heavenlyStem], "stem"),
      palace: must(PALACE_BY_ZH[p.name], `palace ${p.name}`),
      body: p.isBodyPalace,
      main: p.majorStars.map((s) => star<MainStar>(s, MAIN_STARS)).filter((s): s is StarPlacement<MainStar> => s !== null),
      aux: p.minorStars.map((s) => star<AuxStar>(s, AUX_STARS)).filter((s): s is StarPlacement<AuxStar> => s !== null),
      decade: [p.decadal.range[0], p.decadal.range[1]]
    };
  }
  // Cast under the engine's own rules first, then brought to Astro's (brightness, 辛-year 魁钺) the same way a saved
  // chart is, so a recast and a brought-up saved chart always come out identical.
  const chart: ZiweiChart = {
    v: 1,
    engine: ENGINE,
    rules: OLD_RULES[0],
    calcAs,
    solarDate: `${y}-${pad(m)}-${pad(d)}`,
    lunar: { year: raw.lunarDate.lunarYear, month: raw.lunarDate.lunarMonth, day: raw.lunarDate.lunarDay, leap: raw.lunarDate.isLeap },
    yearStem: must(STEM_BY_ZH[raw.chineseDate.yearly[0]], "year stem"),
    yearBranch: must(BRANCH_BY_ZH[raw.chineseDate.yearly[1]], "year branch"),
    hour,
    bureau: must(BUREAU_BY_ZH[a.fiveElementsClass], "bureau"),
    lifeBranch: must(BRANCH_BY_ZH[a.earthlyBranchOfSoulPalace], "life branch"),
    bodyBranch: must(BRANCH_BY_ZH[a.earthlyBranchOfBodyPalace], "body branch"),
    palaces: palaces.map((p) => must(p ?? undefined, "palace missing"))
  };
  return { a, chart: withReference(chart) };
}

/** The whole path: birth details → chart. */
export function buildChart(input: BirthInput): { chart: ZiweiChart; sun: SunTime | null } {
  const { date, hour, sun } = castMoment(input);
  return { chart: castChart(date, hour, input.calcAs), sun };
}

export interface TimingLayer {
  /** Where this layer's Life palace falls on the birth chart. */
  branch: Branch;
  stem: Stem;
  /** Which star each transformation of this layer lands on. */
  mutagens: Record<Mutagen, Star>;
}

export interface Timing {
  /** The person's local date the timing is for (YYYY-MM-DD). */
  date: string;
  lunar: { year: number; month: number; day: number; leap: boolean };
  decade: TimingLayer & { range: [number, number] };
  year: TimingLayer & { yearBranch: Branch };
  month: TimingLayer;
  day: TimingLayer;
}

const layer = (h: { index: number; heavenlyStem: string; mutagen: string[] }): TimingLayer => ({
  branch: must(BRANCHES[(h.index + 2) % 12], "layer branch"),
  stem: must(STEM_BY_ZH[h.heavenlyStem], "layer stem"),
  mutagens: Object.fromEntries(MUTAGENS.map((k, i) => [k, must(STAR_BY_ZH[must(h.mutagen[i], "mutagen")], `star ${h.mutagen[i]}`)])) as Record<Mutagen, Star>
});

/** The decade, year, lunar month and day layers for a chart on the person's local date (YYYY-MM-DD). */
export function timing(chart: ZiweiChart, localDate: string): Timing {
  const [y, m, d] = ymd(chart.solarDate);
  const a = astro.bySolar(`${y}-${m}-${d}`, chart.hour, chart.calcAs, true, "zh-CN");
  const [ty, tm, td] = ymd(localDate);
  // Noon (午, index 6), so the day layer never sits on the 子-hour boundary.
  const h = a.horoscope(`${ty}-${tm}-${td}`, 6);
  const lunar = solar2lunar(`${ty}-${tm}-${td}`);
  const decadeRange = must(a.palaces[h.decadal.index], "decade palace").decadal.range;
  return {
    date: localDate,
    lunar: { year: lunar.lunarYear, month: lunar.lunarMonth, day: lunar.lunarDay, leap: lunar.isLeap },
    decade: { ...layer(h.decadal), range: [decadeRange[0], decadeRange[1]] },
    year: { ...layer(h.yearly), yearBranch: must(BRANCH_BY_ZH[h.yearly.earthlyBranch], "year branch") },
    month: layer(h.monthly),
    day: layer(h.daily)
  };
}

const zhTo = <K extends string>(m: Record<K, string>, extra: Record<string, K> = {}) =>
  ({ ...Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])), ...extra }) as Record<string, K>;
const MINOR_BY_ZH = zhTo(MINOR_ZH);
const CHANGSHENG_BY_ZH = zhTo(CHANGSHENG_ZH);
const BOSHI_BY_ZH = zhTo(BOSHI_ZH);
const JIANGQIAN_BY_ZH = zhTo(JIANGQIAN_ZH);
const SUIQIAN_BY_ZH = zhTo(SUIQIAN_ZH, { 大耗: "sui_po" });

export interface PalaceDetail {
  /** Minor stars (杂曜), in the engine's order. */
  minor: MinorStar[];
  spirits: { changsheng: ChangSheng; boshi: BoShi; jiangqian: JiangQian; suiqian: SuiQian };
  /** 小限: the first ten ages (Chinese count) when the small limit sits in this palace. */
  smallLimit: number[];
}

/** What the detailed chart adds to a saved chart. Worked out on the device each time; never sent or stored. */
export interface ChartDetail {
  /** Twelve palaces in branch order, 子 first, like the chart's. */
  palaces: PalaceDetail[];
  /** 命主 and 身主. */
  lifeLord: Star;
  bodyLord: Star;
  /** The four pillars (year, month, day, hour), with the year turning at 立春 and months at the solar terms. */
  pillars: { stem: Stem; branch: Branch }[];
}

/**
 * The detail for a saved chart, recast from its own date, hour and "calculate as". Null when the recast chart isn't
 * the saved one (a chart saved by another engine version): the detailed view then stays off rather than mix the two.
 * A chart saved under older Astro rules is brought up to the current ones first.
 */
export function chartDetail(saved: ZiweiChart): ChartDetail | null {
  try {
    const chart = withReference(saved);
    const { a, chart: again } = cast(chart.solarDate, chart.hour, chart.calcAs);
    if (JSON.stringify(again.palaces) !== JSON.stringify(chart.palaces) || again.lifeBranch !== chart.lifeBranch) return null;
    const jieKong = jieKongBranch(chart.yearStem);
    const xunKong = xunKongBranch(chart.yearStem, chart.yearBranch);
    const [y, m, d] = ymd(chart.solarDate);
    const gz = getHeavenlyStemAndEarthlyBranchBySolarDate(`${y}-${m}-${d}`, chart.hour);
    const pillar = (p: string[]) => ({ stem: must(STEM_BY_ZH[must(p[0], "stem")], "pillar stem"), branch: must(BRANCH_BY_ZH[must(p[1], "branch")], "pillar branch") });
    const byBranch = new Map<string, Astrolabe["palaces"][number]>(a.palaces.map((p) => [p.earthlyBranch, p]));
    return {
      palaces: BRANCHES.map((b) => {
        const p = must(byBranch.get(BRANCH_ZH_OF[b]), "palace");
        return {
          // 截空 and 旬空 as the reference app shows them, in place of the engine's 截路, 空亡 and 旬空.
          minor: [
            ...p.adjectiveStars.map((s) => MINOR_BY_ZH[s.name]).filter((k): k is MinorStar => k !== undefined && !REPLACED_MINOR.includes(k)),
            ...(b === jieKong ? (["jie_kong"] as const) : []),
            ...(b === xunKong ? (["xun_kong"] as const) : [])
          ],
          spirits: {
            changsheng: must(CHANGSHENG_BY_ZH[p.changsheng12], "长生"),
            boshi: must(BOSHI_BY_ZH[p.boshi12], "博士"),
            jiangqian: must(JIANGQIAN_BY_ZH[p.jiangqian12], "将前"),
            suiqian: must(SUIQIAN_BY_ZH[p.suiqian12], "岁前")
          },
          smallLimit: p.ages.slice(0, 10)
        };
      }),
      lifeLord: must(STAR_BY_ZH[a.soul] as Star | undefined, "命主"),
      bodyLord: must(STAR_BY_ZH[a.body] as Star | undefined, "身主"),
      pillars: [gz.yearly, gz.monthly, gz.daily, gz.hourly].map(pillar)
    };
  } catch {
    return null;
  }
}

const MOVING_BY_ZH = zhTo(MOVING_ZH);
// One cast per chart object while the screen is open, so stepping through years costs only the timing lookup.
const casts = new WeakMap<ZiweiChart, Astrolabe>();

/** A decade (大限) or year (流年) laid over the birth chart. */
export interface ChartLayer extends TimingLayer {
  /** The layer's moving stars (运 for a decade, 流 for a year) per palace, in branch order like the chart's. */
  moving: MovingStar[][];
}

const movingOf = (lists: { name: string }[][], prefix: string, stem: Stem): MovingStar[][] => {
  // The engine lists a layer's stars from 寅; the chart's palaces start at 子.
  const byBranch = BRANCHES.map((_, i) => lists[(i + 10) % 12] ?? []);
  const out = byBranch.map((l) => l.filter((s) => s.name.startsWith(prefix)).map((s) => MOVING_BY_ZH[s.name.slice(1)]).filter((k): k is MovingStar => k !== undefined));
  // The moving 魁 and 钺 follow the layer's stem the way the birth chart's do (see KUI_YUE).
  const want = KUI_YUE[stem];
  for (const [star, to] of [["kui", want.kui], ["yue", want.yue]] as const) {
    const from = out.findIndex((l) => l.includes(star));
    if (from < 0 || BRANCHES[from] === to) continue;
    out[from] = out[from]!.filter((k) => k !== star);
    out[BRANCHES.indexOf(to)]!.push(star);
  }
  return out;
};

/**
 * The decade and year layers for a lunar year of the person's life (worked out at 1 July of that year, inside it).
 * The decade is null before the first ten-year period starts (童限).
 */
export function chartLayers(chart: ZiweiChart, year: number): { decade: ChartLayer | null; year: ChartLayer & { yearBranch: Branch } } {
  let a = casts.get(chart);
  if (!a) casts.set(chart, (a = cast(chart.solarDate, chart.hour, chart.calcAs).a));
  const h = a.horoscope(`${year}-7-1`, 6);
  const age = year - chart.lunar.year + 1;
  const first = Math.min(...chart.palaces.map((p) => p.decade[0]));
  return {
    decade: age < first ? null : { ...layer(h.decadal), moving: movingOf(h.decadal.stars ?? [], "运", layer(h.decadal).stem) },
    year: { ...layer(h.yearly), yearBranch: must(BRANCH_BY_ZH[h.yearly.earthlyBranch], "year branch"), moving: movingOf(h.yearly.stars ?? [], "流", layer(h.yearly).stem) }
  };
}

/** 八字 大运: the eight ten-year luck pillars, from the month pillar, and when they start. */
export interface LuckPeriods {
  /** Forwards for a yang year and male, or a yin year and female; backwards otherwise. */
  forward: boolean;
  /** Time from birth to the first pillar: 3 days to the solar term count as a year, 1 day as 4 months. */
  after: { years: number; months: number; days: number };
  /** Pillars with the age (Chinese count, by Gregorian year) and Gregorian year each starts. */
  pillars: { stem: Stem; branch: Branch; age: number; year: number }[];
}

const HOUR_OF_SLOT = (i: number) => (i === 0 ? 0 : i === 12 ? 23 : 2 * i - 1);

/**
 * 大运 from the chart's own date and two-hour period, so it needs no birth minute: the month pillar is read at the
 * start of each period, which places the solar term to within two hours (about ten days of the start age).
 */
export function luckPeriods(chart: ZiweiChart): LuckPeriods {
  const at = (iso: string, slot: number) => {
    const [a, b, c] = ymd(iso);
    return getHeavenlyStemAndEarthlyBranchBySolarDate(`${a}-${b}-${c}`, slot);
  };
  const g0 = at(chart.solarDate, chart.hour);
  const yearStem = must(STEM_BY_ZH[must(g0.yearly[0], "stem")], "year stem");
  const forward = (STEMS.indexOf(yearStem) % 2 === 0) === (chart.calcAs === "male");
  const month = g0.monthly.join("");
  // Walk the two-hour periods away from birth until the month pillar changes.
  const day0 = Date.parse(`${chart.solarDate}T00:00:00Z`);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const hoursAt = (ms: number, slot: number) => (ms - day0) / 3_600_000 + HOUR_OF_SLOT(slot);
  let hours = 0;
  walk: for (let k = 0; k <= 40; k++) {
    const ms = day0 + (forward ? k : -k) * 86_400_000;
    const slots = forward ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
    for (const s of slots) {
      const h = hoursAt(ms, s);
      const birth = hoursAt(day0, chart.hour);
      if (forward ? h <= birth : h > birth) continue;
      if (at(iso(ms), s).monthly.join("") !== month) {
        // Forwards: the first period of the next month. Backwards: the period just after this one opens this month.
        const next = s === 12 ? hoursAt(ms + 86_400_000, 0) : hoursAt(ms, s + 1);
        hours = forward ? h - birth : birth - next;
        break walk;
      }
    }
  }
  // 1 hour to the term = 5 days of life; a year is 360 of those days and a month 30.
  const life = Math.max(0, Math.round(hours * 5));
  const after = { years: Math.floor(life / 360), months: Math.floor((life % 360) / 30), days: life % 30 };
  const [y, m, d] = ymd(chart.solarDate);
  const start = new Date(Date.UTC(y + after.years, m - 1 + after.months, d + after.days));
  const firstYear = start.getUTCFullYear();
  const ms = STEMS.indexOf(must(STEM_BY_ZH[must(g0.monthly[0], "m stem")], "month stem"));
  const mb = BRANCHES.indexOf(must(BRANCH_BY_ZH[must(g0.monthly[1], "m branch")], "month branch"));
  const step = forward ? 1 : -1;
  return {
    forward,
    after,
    pillars: Array.from({ length: 8 }, (_, i) => ({
      stem: STEMS[(((ms + step * (i + 1)) % 10) + 10) % 10]!,
      branch: BRANCHES[(((mb + step * (i + 1)) % 12) + 12) % 12]!,
      age: firstYear - y + 1 + 10 * i,
      year: firstYear + 10 * i
    }))
  };
}
