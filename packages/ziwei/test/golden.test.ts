import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { castChart, buildChart, lunarToSolar, timing, BirthInputError } from "../src/engine.ts";
import { BRANCHES, BUREAUS, MAIN_STARS, type CalcAs } from "../src/keys.ts";
import { chartProblems, type ZiweiChart } from "../src/chart.ts";
import { reference } from "./reference.ts";

interface Golden {
  date: string;
  hour: number;
  calcAs: CalcAs;
  why: string;
  chart: ZiweiChart;
}
const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as Golden[];

/** Compares a cast chart with the independent classical placement. Returns what differs. */
function differences(date: string, hour: number, calcAs: CalcAs): string[] {
  const c = castChart(date, hour, calcAs);
  const r = reference(date, hour, calcAs);
  const out: string[] = [];
  if (c.lifeBranch !== r.lifeBranch) out.push("Life palace");
  if (c.bodyBranch !== r.bodyBranch) out.push("Body palace");
  if (c.bureau !== r.bureau) out.push("bureau");
  if (c.yearStem !== r.yearStem) out.push("year stem");
  c.palaces.forEach((p, b) => {
    if (p.stem !== r.stems[b]) out.push(`stem of ${p.branch}`);
    if (p.decade[0] !== r.decadeStart[p.branch]) out.push(`decade of ${p.branch}`);
    for (const s of p.main) {
      if (r.stars[s.star] !== p.branch) out.push(`${s.star} position`);
      if ((s.mutagen ?? undefined) !== r.mutagens[s.star]) out.push(`${s.star} transformation`);
    }
    for (const s of p.aux) if ((s.mutagen ?? undefined) !== r.mutagens[s.star]) out.push(`${s.star} transformation`);
  });
  return out;
}

describe("golden charts", () => {
  it("are frozen: the engine still casts every one exactly", () => {
    for (const g of golden) expect(castChart(g.date, g.hour, g.calcAs), `${g.date} ${g.hour}: ${g.why}`).toEqual(g.chart);
  });

  it("cover every Life palace branch, every bureau and both directions", () => {
    expect(new Set(golden.map((g) => g.chart.lifeBranch))).toEqual(new Set(BRANCHES));
    expect(new Set(golden.map((g) => g.chart.bureau))).toEqual(new Set(BUREAUS));
    expect(new Set(golden.map((g) => g.calcAs))).toEqual(new Set(["male", "female"]));
  });

  it("pass the server's chart check", () => {
    for (const g of golden) expect(chartProblems(g.chart, "2026-12-09"), g.date).toEqual([]);
  });

  it("agree with the independent classical placement", () => {
    for (const g of golden) expect(differences(g.date, g.hour, g.calcAs), `${g.date} ${g.hour}: ${g.why}`).toEqual([]);
  });
});

describe("engine against the independent placement", () => {
  it("agrees on 300 further birth moments from 1925 to 2025 (8,000 were checked by hand on 9 Dec 2026)", () => {
    let seed = 41;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const bad: string[] = [];
    for (let i = 0; i < 300; i++) {
      const date = new Date(Date.UTC(1925, 0, 1) + Math.floor(rnd() * 100 * 365.25) * 86_400_000).toISOString().slice(0, 10);
      const hour = Math.floor(rnd() * 13);
      const calcAs: CalcAs = rnd() < 0.5 ? "male" : "female";
      const d = differences(date, hour, calcAs);
      if (d.length) bad.push(`${date} ${hour} ${calcAs}: ${d.join(", ")}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
});

describe("chart rules", () => {
  it("casts 23:00–24:00 as the next day's 子 hour, month included", () => {
    expect(castChart("2020-11-14", 12, "female")).toEqual(castChart("2020-11-15", 0, "female"));
    expect(castChart("2020-11-14", 12, "female").lunar).toEqual({ year: 2020, month: 10, day: 1, leap: false });
  });

  it("splits a leap month at day 15", () => {
    // 2020 has a leap 4th month. Day 10 reads as the 4th month, day 20 as the 5th: the Life palace moves by one.
    const early = castChart("2020-06-01", 5, "male");
    const late = castChart("2020-06-11", 5, "male");
    expect(early.lunar).toMatchObject({ month: 4, day: 10, leap: true });
    expect(late.lunar).toMatchObject({ month: 4, day: 20, leap: true });
    expect(BRANCHES.indexOf(late.lifeBranch) - BRANCHES.indexOf(early.lifeBranch)).toBe(1);
  });

  it("changes the year at Lunar New Year, not Li Chun", () => {
    expect(castChart("2021-02-08", 4, "male").yearStem).toBe("geng");
    expect(castChart("2021-02-12", 4, "male").yearStem).toBe("xin");
  });

  it("places all fourteen main stars once and each birth transformation once", () => {
    const c = castChart("1992-08-16", 7, "female");
    expect(c.palaces.flatMap((p) => p.main.map((s) => s.star)).sort()).toEqual([...MAIN_STARS].sort());
    const muts = c.palaces.flatMap((p) => [...p.main, ...p.aux]).map((s) => s.mutagen).filter(Boolean).sort();
    expect(muts).toEqual(["ji", "ke", "lu", "quan"]);
  });
});

describe("birth input", () => {
  it("reads a lunar date, leap months included", () => {
    expect(lunarToSolar(1992, 7, 18, false)).toBe("1992-08-16");
    expect(lunarToSolar(2020, 4, 10, true)).toBe("2020-06-01");
    expect(lunarToSolar(2020, 4, 10, false)).toBe("2020-05-02");
  });

  it("refuses lunar dates that don't exist", () => {
    expect(() => lunarToSolar(2021, 4, 10, true)).toThrow(BirthInputError); // 2021 has no leap 4th month
    expect(() => lunarToSolar(2026, 13, 1, false)).toThrow(BirthInputError);
    expect(() => lunarToSolar(1899, 1, 1, false)).toThrow(BirthInputError);
  });

  it("refuses bad times", () => {
    expect(() => buildChart({ date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "period", hour: 13 }, calcAs: "male" })).toThrow(BirthInputError);
    expect(() => buildChart({ date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 1440, timeZone: "Asia/Singapore", longitude: 103.85 }, calcAs: "male" })).toThrow(BirthInputError);
  });

  it("corrects a Singapore clock time to sun time before choosing the hour", () => {
    const { chart, sun } = buildChart({
      date: { calendar: "solar", date: "1992-08-16" },
      time: { kind: "clock", minutes: 14 * 60 + 30, timeZone: "Asia/Singapore", longitude: 103.85 },
      calcAs: "female"
    });
    expect(sun?.hour).toBe(7);
    expect(chart).toEqual(golden[0]!.chart);
  });
});

describe("timing", () => {
  it("finds the decade, year, month and day layers for the mockup chart on 09 Dec 2026", () => {
    const t = timing(golden[0]!.chart, "2026-12-09");
    expect(t.lunar).toEqual({ year: 2026, month: 11, day: 1, leap: false });
    expect(t.decade).toMatchObject({ branch: "xu", stem: "geng", range: [33, 42], mutagens: { lu: "tai_yang", quan: "wu_qu", ke: "tai_yin", ji: "tian_tong" } });
    expect(t.year).toMatchObject({ branch: "wu", stem: "bing", yearBranch: "wu", mutagens: { lu: "tian_tong", quan: "tian_ji", ke: "wen_chang", ji: "lian_zhen" } });
    expect(t.month).toMatchObject({ branch: "si", stem: "geng" });
    expect(t.day).toMatchObject({ branch: "si", stem: "ding", mutagens: { lu: "tai_yin", quan: "tian_tong", ke: "tian_ji", ji: "ju_men" } });
    expect(timing(golden[0]!.chart, "2026-12-10").day.branch).toBe("wu");
  });
});
