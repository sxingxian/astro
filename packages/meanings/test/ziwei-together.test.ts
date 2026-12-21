import { PALACES, STEM_MUTAGENS } from "@astro/ziwei";
import { castChart } from "@astro/ziwei/engine";
import { describe, expect, it } from "vitest";
import { togetherReading, ZIWEI_FIELDS, ziweiLibrary, ziweiWith } from "../src/ziwei";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice|doomed|fated to|soulmate|compatib|score|break ?up|divorce|cheat)\b/i;
const zhBanned = /必定|一定会|保证|诊断|治愈|投资建议|官司|注定|大凶|血光|死亡|寿命|分手|离婚|出轨|合不来|配对分数/;
const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei together (合盘)", () => {
  it("has a 化禄 and a 化忌 line for every palace, each naming whose palace it is", () => {
    for (const lib of [en, zh]) for (const m of ["lu", "ji"] as const) expect(Object.keys(lib.timing.together[m]).sort()).toEqual([...PALACES].sort());
    for (const m of ["lu", "ji"] as const)
      for (const p of PALACES) {
        const e = en.timing.together[m][p];
        const z = zh.timing.together[m][p];
        expect(e, `${m}/${p}`).toContain("{who}");
        expect(z, `${m}/${p}`).toContain("{who}");
        for (const who of ["your", "their"]) {
          expect(words(e.replaceAll("{who}", who)), `${m}/${p}`).toBeGreaterThanOrEqual(15);
          expect(words(e.replaceAll("{who}", who)), `${m}/${p}`).toBeLessThanOrEqual(40);
        }
        expect(chars(z), `${m}/${p}`).toBeGreaterThanOrEqual(30);
        expect(chars(z), `${m}/${p}`).toBeLessThanOrEqual(80);
        expect(e).not.toMatch(banned);
        expect(z).not.toMatch(zhBanned);
      }
    // Rest and pace, never illness.
    expect(en.timing.together.lu.health).toMatch(/rest/);
    expect(en.timing.together.ji.health).toMatch(/rest/);
    expect(zh.timing.together.ji.health).toMatch(/休息/);
  });

  it("finds where each birth year's 化禄 and 化忌 land in the other chart, and the palaces both charts light up", () => {
    const me = castChart("1992-08-16", 7, "female");
    const them = castChart("1990-03-05", 3, "male");
    const r = togetherReading(en, me, them, "en");
    expect(r.mine.map((x) => [x.mutagen, x.star])).toEqual([["lu", STEM_MUTAGENS[me.yearStem].lu], ["ji", STEM_MUTAGENS[me.yearStem].ji]]);
    for (const x of r.mine) expect(them.palaces.find((p) => p.palace === x.palace)!.main.concat(them.palaces.find((p) => p.palace === x.palace)!.aux as never).some((s) => s.star === x.star)).toBe(true);
    for (const x of r.theirs) expect(me.palaces.find((p) => p.palace === x.palace)!.main.concat(me.palaces.find((p) => p.palace === x.palace)!.aux as never).some((s) => s.star === x.star)).toBe(true);
    expect(r.mine[0]!.text).toContain("their");
    expect(r.theirs[0]!.text).toContain("your");
    expect(r.mine[0]!.text).not.toContain("{who}");
    for (const p of r.shared) for (const c of [me, them]) expect(c.palaces.find((x) => x.palace === p)!.main.some((s) => s.brightness === "miao" || s.brightness === "wang")).toBe(true);
    const z = togetherReading(zh, me, them, "zh");
    expect(z.mine[0]!.text).toContain("对方的");
    expect(z.theirs[0]!.text).toContain("你的");
  });

  it("is editable, and an edit that drops {who} is ignored", () => {
    expect(ZIWEI_FIELDS.map((f) => f.key)).toContain("ziwei.together.lu_career.text");
    const lib = ziweiWith("en", { "ziwei.together.lu_career.text": "Edited for {who} work.", "ziwei.together.ji_home.text": "No placeholder." });
    expect(lib.timing.together.lu.career).toBe("Edited for {who} work.");
    expect(lib.timing.together.ji.home).toBe(en.timing.together.ji.home);
  });
});
