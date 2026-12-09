import { allCards, ORACLE_IDS, oracleCards } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { applyOracleOverrides, ORACLE_FIELDS, oracleComplete, oracleFieldText, oracleMeaning, oracleMeanings, parseKeywords } from "../src/oracle";
import { oracleMeaningIn, oracleZhMeanings } from "../src/oracle/zh";

const words = (s: string) => s.trim().split(/\s+/).length;
const TAROT_NAME = new RegExp(`\\b(${allCards.filter((c) => c.arcana === "major").map((c) => c.name).join("|")})\\b`);

describe("Astro Oracle meanings", () => {
  it("has one English and one Chinese meaning per card, in deck order", () => {
    expect(oracleComplete()).toBe(true);
    expect(oracleZhMeanings.map((m) => m.cardId)).toEqual(ORACLE_IDS);
  });

  it("keeps the English to the house lengths and voice", () => {
    for (const m of oracleMeanings) {
      expect(words(m.message), m.cardId).toBeGreaterThanOrEqual(50);
      expect(words(m.message), m.cardId).toBeLessThanOrEqual(90);
      for (const line of [m.asTheme, m.asAdvice]) {
        expect(line, m.cardId).toMatch(/^[A-Z][^.!?]*[.?]$/); // one sentence
        expect(words(line), m.cardId).toBeLessThanOrEqual(22);
      }
      expect(m.asTheme, m.cardId).toMatch(/^Read (the|today's) cards/);
      expect(`${m.message} ${m.asTheme} ${m.asAdvice}`, m.cardId).not.toMatch(/\bwill\b/i); // reflective, no promises
      expect(m.message, m.cardId).not.toMatch(TAROT_NAME);
      expect(new Set(m.keywords).size).toBe(3);
    }
  });

  it("keeps the Chinese complete and in Chinese", () => {
    for (const m of oracleZhMeanings) {
      expect(m.message.length, m.cardId).toBeGreaterThanOrEqual(80);
      expect(m.message.length, m.cardId).toBeLessThanOrEqual(200);
      for (const text of [m.message, m.asTheme, m.asAdvice, ...m.keywords]) expect(text, m.cardId).not.toMatch(/[A-Za-z]/);
      expect(m.asTheme.endsWith("。") || m.asTheme.endsWith("？"), m.cardId).toBe(true);
      expect(m.asAdvice.endsWith("。"), m.cardId).toBe(true);
    }
  });

  it("finds meanings by language and refuses tarot ids", () => {
    expect(oracleMeaningIn("oracle-patience", "zh").keywords[0]).toBe("好好等待");
    expect(oracleMeaningIn("oracle-patience", "en")).toBe(oracleMeaning("oracle-patience"));
    expect(() => oracleMeaning("the-star")).toThrow(RangeError);
    expect(() => oracleMeaningIn("the-star", "zh")).toThrow(RangeError);
    expect(oracleCards.length).toBe(oracleMeanings.length);
  });

  it("applies published overrides, keeping keywords whole", () => {
    const m = oracleMeaning("oracle-courage");
    const o = applyOracleOverrides(m, { "oracle.oracle-courage.message": "New text.", "oracle.oracle-courage.keywords": "a, b, c", "oracle.oracle-courage.as_advice": "Do it." });
    expect(o.message).toBe("New text.");
    expect(o.keywords).toEqual(["a", "b", "c"]);
    expect(o.asAdvice).toBe("Do it.");
    expect(o.asTheme).toBe(m.asTheme);
    expect(applyOracleOverrides(m, { "oracle.oracle-courage.keywords": "only, two" }).keywords).toEqual(m.keywords);
    expect(parseKeywords("耐心、时机、沉稳")).toEqual(["耐心", "时机", "沉稳"]);
    for (const f of ORACLE_FIELDS) expect(oracleFieldText(m, f.field).length).toBeLessThanOrEqual(f.max);
  });
});
