import { expect, it } from "vitest";
import { fieldText, MEANING_FIELDS } from "../src/fields";
import type { Meaning } from "../src/types";

// The house rules (STYLE.md) every meaning set follows, shared by the Astro and Astro Marseille sets.

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const total = (paras: string[]) => paras.reduce((n, p) => n + words(p), 0);
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice)\b/i;

const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const zhBanned = /必定|一定会|保证|诊断|治愈|治好|投资建议|官司/;

/** One card's English checks, inside its `describe`. Trumps (Majors and the extras) have a theme line, Minors a clarifier. */
export function englishChecks(m: Meaning, trump: boolean): void {
  it("has summaries of 4–14 words", () => {
    for (const s of [m.upright.summary, m.reversed.summary]) {
      expect(words(s), s).toBeGreaterThanOrEqual(4);
      expect(words(s), s).toBeLessThanOrEqual(14);
    }
  });

  it("has an upright body of 2–3 paragraphs and 110–220 words", () => {
    expect(m.upright.body.length).toBeGreaterThanOrEqual(2);
    expect(m.upright.body.length).toBeLessThanOrEqual(3);
    expect(total(m.upright.body)).toBeGreaterThanOrEqual(110);
    expect(total(m.upright.body)).toBeLessThanOrEqual(220);
  });

  it("has a reversed body of 2 paragraphs and 80–170 words", () => {
    expect(m.reversed.body).toHaveLength(2);
    expect(total(m.reversed.body)).toBeGreaterThanOrEqual(80);
    expect(total(m.reversed.body)).toBeLessThanOrEqual(170);
  });

  it("has position lines of 8–30 words", () => {
    for (const s of Object.values(m.positions)) {
      expect(words(s), s).toBeGreaterThanOrEqual(8);
      expect(words(s), s).toBeLessThanOrEqual(30);
    }
  });

  it("has the right pair line for its arcana", () => {
    if (trump) {
      expect(m.asClarifier).toBeUndefined();
      expect(words(m.asTheme ?? "")).toBeGreaterThanOrEqual(8);
      expect(words(m.asTheme ?? "")).toBeLessThanOrEqual(30);
    } else {
      expect(m.asTheme).toBeUndefined();
      expect(words(m.asClarifier ?? "")).toBeGreaterThanOrEqual(8);
      expect(words(m.asClarifier ?? "")).toBeLessThanOrEqual(30);
    }
  });

  it("avoids fatalism and professional advice", () => {
    const text = [m.upright.summary, ...m.upright.body, m.reversed.summary, ...m.reversed.body, ...Object.values(m.positions), m.asTheme ?? "", m.asClarifier ?? ""].join(" ");
    expect(text).not.toMatch(banned);
  });
}

/**
 * The shape of a set's Chinese clarifier lines. Either way the line starts with its verb, so `pairText` can put it
 * straight after the card's name: Astro's say "带来…，所以这个主题…。", Astro Marseille's "为旁边的大牌加入…。".
 */
export const ASTRO_ZH_CLARIFIER = /^带来[^，]+，所以这个主题.+。$/;
export const MARSEILLE_ZH_CLARIFIER = /^为(旁边的)?大牌.+。$/;

/** One card's Chinese checks against its English, inside its `describe`. */
export function chineseChecks(zh: Meaning, en: Meaning, clarifier: RegExp): void {
  it("has the English's fields and paragraph counts", () => {
    expect(zh.upright.body).toHaveLength(en.upright.body.length);
    expect(zh.reversed.body).toHaveLength(en.reversed.body.length);
    expect(zh.asTheme === undefined).toBe(en.asTheme === undefined);
    expect(zh.asClarifier === undefined).toBe(en.asClarifier === undefined);
  });

  it("stays within the editor's limits, in Chinese only", () => {
    for (const { field, max } of MEANING_FIELDS) {
      const text = fieldText(zh, field);
      if (text === undefined) continue;
      expect(text.length, `${field}`).toBeLessThanOrEqual(max);
      expect(text, field).not.toMatch(/[A-Za-z]/);
      expect(text, field).not.toMatch(zhBanned);
    }
  });

  it("has summaries of 6–24 characters and lines of 12–60", () => {
    for (const s of [zh.upright.summary, zh.reversed.summary]) expect(chars(s), s).toSatisfy((n: number) => n >= 6 && n <= 24);
    for (const s of [...Object.values(zh.positions), zh.asTheme ?? zh.asClarifier ?? ""]) expect(chars(s), s).toSatisfy((n: number) => n >= 12 && n <= 60);
  });

  it("reads as a Chinese clarifier", () => {
    if (zh.asClarifier !== undefined) expect(zh.asClarifier).toMatch(clarifier);
  });
}
