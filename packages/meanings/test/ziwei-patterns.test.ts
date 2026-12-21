import { PATTERNS, WORTH_KNOWING } from "@astro/ziwei";
import { describe, expect, it } from "vitest";
import { patternText, ZIWEI_FIELDS, ziweiLibrary, ziweiWith } from "../src/ziwei";

// The house rules (STYLE.md), as for the other Zi Wei texts.
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice|bad luck year|doomed|fated to|disaster|misfortune|ill|illness|disease)\b/i;
const zhBanned = /必定|一定会|保证|诊断|治愈|治好|投资建议|官司|注定|大凶|血光|死亡|寿命|灾|祸|疾病/;
const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei patterns (格局)", () => {
  it("has a name and meaning for all 40, in catalogue order, in both languages", () => {
    expect(en.patterns.map((p) => p.pattern)).toEqual([...PATTERNS]);
    expect(zh.patterns.map((p) => p.pattern)).toEqual([...PATTERNS]);
  });

  it("English: names up to 8 words, meanings 40–75 words, all different, no fatalism", () => {
    for (const p of en.patterns) {
      expect(words(p.name), p.pattern).toBeLessThanOrEqual(8);
      expect(words(p.text), p.pattern).toBeGreaterThanOrEqual(40);
      expect(words(p.text), p.pattern).toBeLessThanOrEqual(75);
      expect(`${p.name} ${p.text}`, p.pattern).not.toMatch(banned);
    }
    expect(new Set(en.patterns.map((p) => p.text)).size).toBe(40);
    expect(new Set(en.patterns.map((p) => p.name)).size).toBe(40);
  });

  it("中文: names up to 12 characters, meanings 60–150 characters, all different, no fatalism", () => {
    for (const p of zh.patterns) {
      expect(chars(p.name), p.pattern).toBeLessThanOrEqual(12);
      expect(chars(p.text), p.pattern).toBeGreaterThanOrEqual(60);
      expect(chars(p.text), p.pattern).toBeLessThanOrEqual(150);
      expect(`${p.name}${p.text}`, p.pattern).not.toMatch(zhBanned);
    }
    expect(new Set(zh.patterns.map((p) => p.text)).size).toBe(40);
  });

  it("every 'worth knowing' meaning gives something to do, not only a warning", () => {
    const act = /\b(keep|choose|say|build|give|decide|write|read|let|take|use|protect|put|rest)\b/i;
    for (const k of WORTH_KNOWING) expect(patternText(en, k).text, k).toMatch(act);
  });

  it("names and meanings are editable in the portal", () => {
    const keys = ZIWEI_FIELDS.map((f) => f.key);
    expect(keys).toContain("ziwei.pattern.huo_tan.name");
    expect(keys).toContain("ziwei.pattern.huo_tan.text");
    const edited = ziweiWith("en", { "ziwei.pattern.huo_tan.text": "Edited." });
    expect(patternText(edited, "huo_tan").text).toBe("Edited.");
    expect(patternText(edited, "ling_tan").text).toBe(patternText(en, "ling_tan").text);
  });
});
