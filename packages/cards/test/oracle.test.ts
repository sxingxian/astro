import { describe, expect, it } from "vitest";
import { allCards, deckExtras, getCard, isOracleCard, ORACLE_IDS, ORACLE_SETS, oracleCard, oracleCards, oracleName, UnknownCardError } from "../src/index";

describe("Astro Oracle", () => {
  it("has 52 cards, 13 in each set, numbered 1 to 52 in deck order", () => {
    expect(oracleCards).toHaveLength(52);
    for (const set of ORACLE_SETS) expect(oracleCards.filter((c) => c.set === set)).toHaveLength(13);
    expect(oracleCards.map((c) => c.number)).toEqual(Array.from({ length: 52 }, (_, i) => i + 1));
    expect(ORACLE_IDS).toEqual(oracleCards.map((c) => c.id));
  });

  it("has unique oracle- ids that never collide with a tarot card", () => {
    expect(new Set(ORACLE_IDS).size).toBe(52);
    for (const id of ORACLE_IDS) expect(id).toMatch(/^oracle-[a-z]+$/);
    const tarot = new Set([...allCards, ...deckExtras].map((c) => c.id));
    expect(ORACLE_IDS.filter((id) => tarot.has(id))).toEqual([]);
  });

  it("keeps oracle and tarot apart in lookups", () => {
    expect(isOracleCard("oracle-patience")).toBe(true);
    expect(isOracleCard("the-star")).toBe(false);
    expect(() => getCard("oracle-patience")).toThrow(UnknownCardError);
    expect(() => oracleCard("the-star")).toThrow(RangeError);
  });

  it("names every card in English and Chinese, uniquely and differently from tarot names", () => {
    expect(oracleName("oracle-patience")).toBe("Patience");
    expect(oracleName("oracle-patience", "zh")).toBe("耐心");
    expect(new Set(oracleCards.map((c) => c.name)).size).toBe(52);
    expect(new Set(oracleCards.map((c) => c.nameZh)).size).toBe(52);
    const tarotNames = new Set(allCards.map((c) => c.name.replace(/^The /, "")));
    expect(oracleCards.filter((c) => tarotNames.has(c.name)).map((c) => c.name)).toEqual([]);
  });
});
