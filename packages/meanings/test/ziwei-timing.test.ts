import { MUTAGENS, PALACES } from "@astro/ziwei";
import { castChart, timing } from "@astro/ziwei/engine";
import { describe, expect, it } from "vitest";
import { dailyReading, monthlyReading, ZIWEI_FIELDS, ziweiLibrary, ziweiWith } from "../src/ziwei";
import { DAY_LEAN_ON, dayLeanOnWith } from "../src/ziwei/day";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice|bad luck year|doomed|fated to)\b/i;
const zhBanned = /必定|一定会|保证|诊断|治愈|治好|投资建议|官司|注定|大凶|血光|死亡|寿命/;

const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei timing lines (batch 3)", () => {
  it("cover every transformation in every palace, and every palace for month and day, in both languages", () => {
    for (const [lib, day] of [[en, DAY_LEAN_ON.en], [zh, DAY_LEAN_ON.zh]] as const) {
      for (const m of MUTAGENS) expect(Object.keys(lib.timing.mutagenInPalace[m]).sort()).toEqual([...PALACES].sort());
      expect(Object.keys(lib.timing.monthFocus).sort()).toEqual([...PALACES].sort());
      expect(Object.keys(lib.timing.yearFocus).sort()).toEqual([...PALACES].sort());
      expect(Object.keys(day).sort()).toEqual([...PALACES].sort());
      expect(lib.timing.borrows).toContain("{stars}");
      expect(lib.timing.borrows).toContain("{palace}");
    }
  });

  it("English: lengths, no repeats, no fatalism or professional advice", () => {
    const all: string[] = [];
    for (const m of MUTAGENS) for (const p of PALACES) {
      const t = en.timing.mutagenInPalace[m][p];
      expect(words(t), `${m}/${p}`).toBeGreaterThanOrEqual(20);
      expect(words(t), `${m}/${p}`).toBeLessThanOrEqual(45);
      all.push(t);
    }
    for (const p of PALACES) {
      expect(words(en.timing.monthFocus[p]), p).toBeGreaterThanOrEqual(12);
      expect(words(en.timing.monthFocus[p]), p).toBeLessThanOrEqual(40);
      expect(words(en.timing.yearFocus[p]), p).toBeGreaterThanOrEqual(15);
      expect(words(en.timing.yearFocus[p]), p).toBeLessThanOrEqual(45);
      expect(en.timing.yearFocus[p], p).not.toMatch(banned);
      all.push(en.timing.yearFocus[p]);
      expect(words(DAY_LEAN_ON.en[p]), p).toBeGreaterThanOrEqual(10);
      expect(words(DAY_LEAN_ON.en[p]), p).toBeLessThanOrEqual(35);
      all.push(en.timing.monthFocus[p], DAY_LEAN_ON.en[p]);
    }
    expect(new Set(all).size).toBe(all.length);
    expect(all.join(" ")).not.toMatch(banned);
  });

  it("Chinese: lengths, no repeats, no fatalism or professional advice, no English", () => {
    const all: string[] = [];
    for (const m of MUTAGENS) for (const p of PALACES) {
      const t = zh.timing.mutagenInPalace[m][p];
      expect(chars(t), `${m}/${p}`).toBeGreaterThanOrEqual(35);
      expect(chars(t), `${m}/${p}`).toBeLessThanOrEqual(100);
      all.push(t);
    }
    for (const p of PALACES) {
      expect(chars(zh.timing.monthFocus[p]), p).toBeGreaterThanOrEqual(20);
      expect(chars(zh.timing.yearFocus[p]), p).toBeGreaterThanOrEqual(30);
      expect(chars(zh.timing.yearFocus[p]), p).toBeLessThanOrEqual(90);
      expect(zh.timing.yearFocus[p], p).not.toMatch(zhBanned);
      all.push(zh.timing.yearFocus[p]);
      expect(chars(DAY_LEAN_ON.zh[p]), p).toBeGreaterThanOrEqual(15);
      all.push(zh.timing.monthFocus[p], DAY_LEAN_ON.zh[p]);
    }
    expect(new Set(all).size).toBe(all.length);
    expect(all.join("")).not.toMatch(zhBanned);
    expect(all.join("")).not.toMatch(/[A-Za-z]{2,}/);
  });

  it("describes 化忌 as care and patience, never bad luck", () => {
    for (const p of PALACES) {
      expect(en.timing.mutagenInPalace.ji[p]).not.toMatch(/\b(unlucky|misfortune|disaster|danger)/i);
      expect(zh.timing.mutagenInPalace.ji[p]).not.toMatch(/倒霉|灾|凶|危险/);
    }
    expect(en.timing.mutagenInPalace.ji.health).toMatch(/doctor/);
    expect(zh.timing.mutagenInPalace.ji.health).toMatch(/医生/);
  });
});

describe("monthly reading and daily insight", () => {
  // The mockup chart: 16 Aug 1992, 未 hour, female, on 09 Dec 2026 (lunar month 11, day 1).
  const chart = castChart("1992-08-16", 7, "female");
  const t = timing(chart, "2026-12-09");

  it("reads the month through Career, which borrows Partner's stars, with Abundance on the Sun in Home and Friction on Tian Tong in Parents", () => {
    const r = monthlyReading(en, chart, t, "en");
    expect(r.palace).toBe("career");
    expect(r.focus).toBe(en.timing.monthFocus.career);
    expect(r.stars).toBe("No main star sits here, so this palace borrows Lian Zhen (Principle) and Tan Lang (Desire) from Partner across the chart.");
    expect(r.help).toEqual({ star: "tai_yang", palace: "home", text: en.timing.mutagenInPalace.lu.home });
    expect(r.watch).toEqual({ star: "tian_tong", palace: "parents", text: en.timing.mutagenInPalace.ji.parents });
  });

  it("reads the day in Chinese, with Abundance on the Moon in Children and Friction on Ju Men in Siblings", () => {
    const r = dailyReading(zh, chart, t, "zh", DAY_LEAN_ON.zh);
    expect(r.palace).toBe("career");
    expect(r.focus).toBe(DAY_LEAN_ON.zh.career);
    expect(r.stars).toBe("此宫没有主星，借对宫夫妻的廉贞、贪狼来看。");
    expect(r.help).toMatchObject({ star: "tai_yin", palace: "children" });
    expect(r.watch).toMatchObject({ star: "ju_men", palace: "siblings" });
  });

  it("names a palace's own stars when it has them", () => {
    const next = timing(chart, "2026-12-10");
    const r = dailyReading(en, chart, next, "en", DAY_LEAN_ON.en);
    expect(r.palace).toBe("friends");
    expect(r.stars).toBe("Tian Ji (Strategist)");
  });
});

describe("timing overrides", () => {
  it("lists the new fields and applies them", () => {
    const keys = ZIWEI_FIELDS.map((f) => f.key);
    expect(keys).toContain("ziwei.mut.ji_health.text");
    expect(keys).toContain("ziwei.month.career.text");
    expect(keys).toContain("ziwei.day.inner.text");
    expect(keys).toContain("ziwei.label.borrows.text");
    expect(new Set(keys).size).toBe(keys.length);
    const lib = ziweiWith("en", { "ziwei.month.career.text": "Edited.", "ziwei.mut.lu_home.text": "Home edit." });
    expect(lib.timing.monthFocus.career).toBe("Edited.");
    expect(lib.timing.mutagenInPalace.lu.home).toBe("Home edit.");
  });

  it("ignores a borrows edit that drops a placeholder", () => {
    expect(ziweiWith("en", { "ziwei.label.borrows.text": "Empty palace." }).timing.borrows).toBe(en.timing.borrows);
    expect(ziweiWith("en", { "ziwei.label.borrows.text": "Borrows {stars} from {palace}." }).timing.borrows).toBe("Borrows {stars} from {palace}.");
  });
});

describe("daily Lean on lines", () => {
  it("stay out of the library the app bundles, and take the owner's overrides", () => {
    expect(JSON.stringify(ziweiLibrary("en"))).not.toContain(DAY_LEAN_ON.en.career);
    expect(JSON.stringify(ziweiLibrary("zh"))).not.toContain(DAY_LEAN_ON.zh.career);
    expect(dayLeanOnWith("en", { "ziwei.day.career.text": "Edited." }).career).toBe("Edited.");
    expect(dayLeanOnWith("zh").life).toBe(DAY_LEAN_ON.zh.life);
  });
});
