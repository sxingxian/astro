import {
  BRANCHES, BRIGHTNESS, BUREAUS, CALC_AS, MAIN_STARS, AUX_STARS, MUTAGENS, PALACES, STEMS, BUREAU_NUMBER,
  type Branch, type Brightness, type Bureau, type CalcAs, type MainStar, type AuxStar, type Mutagen, type Palace, type Stem
} from "./keys.ts";
import { OLD_RULES, RULES, type Rules } from "./rules.ts";

export interface StarPlacement<S extends string> {
  star: S;
  brightness: Brightness | null;
  /** The birth year's transformation on this star, if any. */
  mutagen: Mutagen | null;
}

export interface ChartPalace {
  branch: Branch;
  stem: Stem;
  palace: Palace;
  body: boolean;
  main: StarPlacement<MainStar>[];
  aux: StarPlacement<AuxStar>[];
  /** The ages of the ten-year period that runs through this palace, e.g. [33, 42]. */
  decade: [number, number];
}

/**
 * A finished chart, as Astro stores it (encrypted) and as the browser draws it. Plain JSON, about 3 KB.
 * It holds no name, place or clock time: only what the chart itself shows.
 */
export interface ZiweiChart {
  v: 1;
  engine: string;
  /** The rules it was cast under: `RULES`, or an older string still accepted (see `withReference`). */
  rules: Rules;
  calcAs: CalcAs;
  /** The solar date the chart was cast for, after the sun-time step (YYYY-MM-DD). */
  solarDate: string;
  lunar: { year: number; month: number; day: number; leap: boolean };
  yearStem: Stem;
  yearBranch: Branch;
  /** The two-hour period: 0 早子 (00–01), 1 丑 … 11 亥, 12 晚子 (23–24). */
  hour: number;
  bureau: Bureau;
  lifeBranch: Branch;
  bodyBranch: Branch;
  /** Twelve palaces in branch order, 子 first. */
  palaces: ChartPalace[];
}

/** Largest stored chart, in characters of JSON. A real chart is about 3 KB. */
export const MAX_CHART_JSON = 8_000;

type Check = (ok: boolean, why: string) => void;

const isInt = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
const isOneOf = <T extends string>(list: readonly T[], x: unknown): x is T => typeof x === "string" && (list as readonly string[]).includes(x);
const exactKeys = (o: object, keys: readonly string[]) => {
  const k = Object.keys(o);
  return k.length === keys.length && keys.every((x) => Object.hasOwn(o, x));
};
const isPlainObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function realDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function placement<S extends string>(x: unknown, stars: readonly S[], check: Check, where: string): x is StarPlacement<S> {
  if (!isPlainObject(x) || !exactKeys(x, ["star", "brightness", "mutagen"])) return check(false, `${where}: star shape`), false;
  check(isOneOf(stars, x.star), `${where}: unknown star`);
  check(x.brightness === null || isOneOf(BRIGHTNESS, x.brightness), `${where}: brightness`);
  check(x.mutagen === null || isOneOf(MUTAGENS, x.mutagen), `${where}: mutagen`);
  return true;
}

/**
 * Checks a chart sent by a browser. The server never recalculates a chart (too slow for Workers Free), so it
 * checks the structure strictly: exactly the shape above, every key known, every star once, the palaces in their
 * fixed order. It can't prove the stars sit where the engine would put them; a forged chart only changes the
 * sender's own readings. Returns the problems found (empty when valid).
 */
export function chartProblems(x: unknown, today: string = new Date().toISOString().slice(0, 10)): string[] {
  const problems: string[] = [];
  const check: Check = (ok, why) => {
    if (!ok && problems.length < 20) problems.push(why);
  };
  if (!isPlainObject(x)) return ["not an object"];
  try {
    if (JSON.stringify(x).length > MAX_CHART_JSON) return ["too large"];
  } catch {
    return ["not JSON"];
  }
  const top = ["v", "engine", "rules", "calcAs", "solarDate", "lunar", "yearStem", "yearBranch", "hour", "bureau", "lifeBranch", "bodyBranch", "palaces"];
  if (!exactKeys(x, top)) return ["top-level keys"];
  check(x.v === 1, "version");
  check(typeof x.engine === "string" && /^iztro@\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(x.engine), "engine");
  check(x.rules === RULES || (OLD_RULES as readonly unknown[]).includes(x.rules), "rules");
  check(isOneOf(CALC_AS, x.calcAs), "calcAs");
  check(realDay(x.solarDate) && (x.solarDate as string) >= "1900-02-01" && (x.solarDate as string) <= today, "solarDate");
  const l = x.lunar;
  check(isPlainObject(l) && exactKeys(l, ["year", "month", "day", "leap"]) && isInt(l.year, 1899, 2200) && isInt(l.month, 1, 12) && isInt(l.day, 1, 30) && typeof l.leap === "boolean", "lunar");
  check(isOneOf(STEMS, x.yearStem), "yearStem");
  check(isOneOf(BRANCHES, x.yearBranch), "yearBranch");
  check(isInt(x.hour, 0, 12), "hour");
  check(isOneOf(BUREAUS, x.bureau), "bureau");
  check(isOneOf(BRANCHES, x.lifeBranch), "lifeBranch");
  check(isOneOf(BRANCHES, x.bodyBranch), "bodyBranch");
  if (!Array.isArray(x.palaces) || x.palaces.length !== 12) return [...problems, "palaces"];

  const mains = new Map<string, number>();
  const auxes = new Map<string, number>();
  const mutagens = new Map<string, number>();
  const lifeIndex = BRANCHES.indexOf(x.lifeBranch as Branch);
  x.palaces.forEach((p: unknown, i: number) => {
    const where = `palace ${i}`;
    if (!isPlainObject(p) || !exactKeys(p, ["branch", "stem", "palace", "body", "main", "aux", "decade"])) return check(false, `${where}: shape`);
    check(p.branch === BRANCHES[i], `${where}: branch order`);
    check(isOneOf(STEMS, p.stem), `${where}: stem`);
    // Palaces run backwards through the branches from the Life palace.
    if (lifeIndex >= 0) check(p.palace === PALACES[(lifeIndex - i + 12) % 12], `${where}: palace order`);
    check(typeof p.body === "boolean" && p.body === (p.branch === x.bodyBranch), `${where}: body`);
    check(Array.isArray(p.decade) && p.decade.length === 2 && isInt(p.decade[0], 1, 200) && p.decade[1] === (p.decade[0] as number) + 9, `${where}: decade`);
    for (const [list, stars, seen] of [[p.main, MAIN_STARS, mains], [p.aux, AUX_STARS, auxes]] as const) {
      if (!Array.isArray(list) || list.length > 8) {
        check(false, `${where}: star list`);
        continue;
      }
      for (const s of list) {
        if (!placement(s, stars as readonly string[], check, where)) continue;
        seen.set(s.star, (seen.get(s.star) ?? 0) + 1);
        if (s.mutagen) mutagens.set(s.mutagen, (mutagens.get(s.mutagen) ?? 0) + 1);
      }
    }
  });
  check(MAIN_STARS.every((s) => mains.get(s) === 1) && mains.size === 14, "each main star once");
  check([...auxes.values()].every((n) => n === 1), "aux stars at most once");
  check(MUTAGENS.every((m) => mutagens.get(m) === 1), "each transformation once");
  // Decades start at the bureau's number in the Life palace and step by ten.
  const life = x.palaces[lifeIndex] as ChartPalace | undefined;
  if (life && isOneOf(BUREAUS, x.bureau)) check(life.decade?.[0] === BUREAU_NUMBER[x.bureau], "first decade");
  const starts = (x.palaces as ChartPalace[]).map((p) => p?.decade?.[0]).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
  check(starts.length === 12 && starts.every((n, i) => i === 0 || n === starts[i - 1]! + 10), "decades step by ten");
  return problems;
}

export const isChart = (x: unknown, today?: string): x is ZiweiChart => chartProblems(x, today).length === 0;
