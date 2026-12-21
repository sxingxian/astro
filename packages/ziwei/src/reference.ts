/**
 * Where Astro's chart follows the reference app rather than the engine (owner, 21 Dec 2026: the chart must work
 * exactly like the reference app). Plain functions, no engine: cheap enough for the server and the Simple chart.
 * The evidence is in claude/zi-wei-detailed-chart-plan.md (seven reference charts).
 */
import { brightnessOf } from "./brightness.ts";
import type { ChartPalace, StarPlacement, ZiweiChart } from "./chart.ts";
import { BRANCHES, STEMS, type AuxStar, type Branch, type MinorStar, type Stem } from "./keys.ts";
import { RULES } from "./rules.ts";

/**
 * 天魁 and 天钺 by year stem. The engine follows "六辛逢马虎" (辛: 天魁 午, 天钺 寅); the reference app puts 天魁 in 寅
 * and 天钺 in 午 for 辛, and agrees with the engine for every other stem (checked for 甲 乙 丙 庚 癸).
 */
export const KUI_YUE: Record<Stem, { kui: Branch; yue: Branch }> = {
  jia: { kui: "chou", yue: "wei" }, wu: { kui: "chou", yue: "wei" }, geng: { kui: "chou", yue: "wei" },
  yi: { kui: "zi", yue: "shen" }, ji: { kui: "zi", yue: "shen" },
  bing: { kui: "hai", yue: "you" }, ding: { kui: "hai", yue: "you" },
  xin: { kui: "yin", yue: "wu" },
  ren: { kui: "mao", yue: "si" }, gui: { kui: "mao", yue: "si" }
};

/** 截空, one star, by the birth year's stem (the reference app shows one; the engine gives 截路 and 空亡). */
const JIE_KONG: Record<Stem, Branch> = {
  jia: "shen", yi: "wu", bing: "chen", ding: "yin", wu: "zi", ji: "you", geng: "wei", xin: "si", ren: "mao", gui: "chou"
};

/** 截空's palace for a birth year's stem. */
export const jieKongBranch = (yearStem: Stem): Branch => JIE_KONG[yearStem];

/** 旬空's palace: the first of the two branches the year's ten-day cycle (旬) leaves out, as the reference app shows. */
export function xunKongBranch(yearStem: Stem, yearBranch: Branch): Branch {
  const start = (BRANCHES.indexOf(yearBranch) - STEMS.indexOf(yearStem) + 12) % 12;
  return BRANCHES[(start + 10) % 12]!;
}

/** The engine's own names for the stars these two replace, dropped from the detailed chart. */
export const REPLACED_MINOR: readonly MinorStar[] = ["jie_lu", "kong_wang", "xun_kong"];

const place = <S extends string>(list: StarPlacement<S>[], star: S) => list.findIndex((s) => s.star === star);

/**
 * A chart under Astro's current rules: 天魁 and 天钺 where the reference app puts them, and every main and helpful
 * star's brightness from Astro's table. A chart already under the current rules comes back as it is.
 */
export function withReference(chart: ZiweiChart): ZiweiChart {
  if (chart.rules === RULES) return chart;
  const palaces: ChartPalace[] = chart.palaces.map((p) => ({ ...p, main: [...p.main], aux: [...p.aux] }));
  const want = KUI_YUE[chart.yearStem];
  for (const star of ["tian_kui", "tian_yue"] as const satisfies readonly AuxStar[]) {
    const to = star === "tian_kui" ? want.kui : want.yue;
    const from = palaces.find((p) => place(p.aux, star) >= 0);
    if (!from || from.branch === to) continue;
    const [moved] = from.aux.splice(place(from.aux, star), 1);
    palaces[BRANCHES.indexOf(to)]!.aux.push(moved!);
  }
  return {
    ...chart,
    rules: RULES,
    palaces: palaces.map((p) => ({
      ...p,
      main: p.main.map((s) => ({ ...s, brightness: brightnessOf(s.star, p.branch) })),
      aux: p.aux.map((s) => ({ ...s, brightness: brightnessOf(s.star, p.branch) }))
    }))
  };
}

/** What `withReference` changed that someone who knows the chart would notice: stars that moved, marks that changed. */
export function referenceChanges(before: ZiweiChart, after: ZiweiChart): { moved: string[]; brightness: string[] } {
  const where = (c: ZiweiChart) =>
    new Map(c.palaces.flatMap((p) => [...p.main, ...p.aux].map((s) => [s.star, { branch: p.branch, brightness: s.brightness }] as const)));
  const a = where(before);
  const b = where(after);
  const moved: string[] = [];
  const brightness: string[] = [];
  for (const [star, was] of a) {
    const now = b.get(star);
    if (!now) continue;
    if (now.branch !== was.branch) moved.push(star);
    // A mark that was blank and is now filled in is more detail, not a change.
    else if (was.brightness !== null && was.brightness !== now.brightness) brightness.push(star);
  }
  return { moved, brightness };
}
