import { PALACES, STAR_PAIR_KEYS, STAR_PAIRS, pairOf } from "@astro/ziwei";
import { castChart } from "@astro/ziwei/engine";
import { describe, expect, it } from "vitest";
import { starGroup, starPairText, ZIWEI_FIELDS, ziweiLibrary, ziweiWith } from "../src/ziwei";

// The house rules (STYLE.md), as for the star-in-palace meanings.
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice|bad luck year|doomed|fated to)\b/i;
const zhBanned = /必定|一定会|保证|诊断|治愈|治好|投资建议|官司|注定|大凶|血光|死亡|寿命/;
const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei star groups (星系)", () => {
  const written = [...new Set(en.pairs.map((e) => e.pair))];

  it("knows the 24 pairs, in either order, and nothing else", () => {
    expect(STAR_PAIR_KEYS).toHaveLength(24);
    for (const k of STAR_PAIR_KEYS) {
      expect(pairOf([...STAR_PAIRS[k]])).toBe(k);
      expect(pairOf([...STAR_PAIRS[k]].reverse())).toBe(k);
    }
    expect(pairOf(["zi_wei"])).toBeNull();
    expect(pairOf(["zi_wei", "tian_ji"])).toBeNull();
  });

  it("covers all 24 pairs in all 12 palaces (288), in key order, the same in both languages", () => {
    expect(written).toEqual(STAR_PAIR_KEYS);
    expect(en.pairs).toHaveLength(288);
    const expected = written.flatMap((k) => PALACES.map((p) => `${k}/${p}`));
    expect(en.pairs.map((e) => `${e.pair}/${e.palace}`)).toEqual(expected);
    expect(zh.pairs.map((e) => `${e.pair}/${e.palace}`)).toEqual(expected);
  });

  it("English: 35–70 words, all different, no fatalism or professional advice", () => {
    for (const e of en.pairs) {
      expect(words(e.text), `${e.pair}/${e.palace}`).toBeGreaterThanOrEqual(35);
      expect(words(e.text), `${e.pair}/${e.palace}`).toBeLessThanOrEqual(70);
      expect(e.text, `${e.pair}/${e.palace}`).not.toMatch(banned);
    }
    expect(new Set(en.pairs.map((e) => e.text)).size).toBe(en.pairs.length);
  });

  it("Chinese: 60–150 characters, all different, no fatalism or professional advice, no English", () => {
    for (const e of zh.pairs) {
      expect(chars(e.text), `${e.pair}/${e.palace}`).toBeGreaterThanOrEqual(60);
      expect(chars(e.text), `${e.pair}/${e.palace}`).toBeLessThanOrEqual(150);
      expect(e.text, `${e.pair}/${e.palace}`).not.toMatch(zhBanned);
      expect(e.text).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(new Set(zh.pairs.map((e) => e.text)).size).toBe(zh.pairs.length);
  });

  it("reads the Health palace for rest and pace only", () => {
    for (const e of en.pairs.filter((x) => x.palace === "health")) {
      expect(e.text).toMatch(/rest/i);
      expect(e.text).not.toMatch(/\b(ill|illness|disease|sick|symptom)/i);
    }
    for (const e of zh.pairs.filter((x) => x.palace === "health")) {
      expect(e.text).toMatch(/休息/);
      expect(e.text).not.toMatch(/疾病|生病|病症|症状/);
    }
  });

  it("can be edited in the portal", () => {
    const key = "ziwei.pair.zi_po_travel.text";
    expect(ZIWEI_FIELDS.map((f) => f.key)).toContain(key);
    expect(starPairText(ziweiWith("en", { [key]: "Edited." }), "zi_po", "travel")?.text).toBe("Edited.");
  });

  it("reads each palace of the sample chart by its own group, or the one it borrows", () => {
    // 16 Aug 1992, 未 hour, female: Life 丑 天相 alone, Travel 未 紫微 破军, Health 申 empty (borrows 寅 天同 天梁).
    const chart = castChart("1992-08-16", 7, "female");
    expect(starGroup(en, chart, "chou")).toEqual({ stars: ["tian_xiang"], borrowed: false, pair: null, pairText: null });
    const travel = starGroup(en, chart, "wei");
    expect([travel.pair, travel.borrowed]).toEqual(["zi_po", false]);
    expect(travel.pairText).toBe(starPairText(en, "zi_po", "travel")!.text);
    const health = starGroup(en, chart, "shen");
    expect([health.pair, health.borrowed]).toEqual(["tong_liang", true]);
    expect(health.pairText).toBe(starPairText(en, "tong_liang", "health")!.text);
  });
});
