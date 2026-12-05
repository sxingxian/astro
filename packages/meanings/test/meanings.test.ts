import { allCards, deckExtras, majors, UnknownCardError } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { allMeanings, getMeaning } from "../src/index";
import { englishChecks } from "./checks";

const majorIds = new Set([...majors, ...deckExtras].map((c) => c.id));

describe("meanings", () => {
  it("covers Astro's 78 cards plus the two Medieval Feathers extras, each once", () => {
    expect(allMeanings).toHaveLength(80);
    expect(allMeanings.map((m) => m.cardId).sort()).toEqual([...allCards, ...deckExtras].map((c) => c.id).sort());
  });

  for (const m of allMeanings) describe(m.cardId, () => englishChecks(m, majorIds.has(m.cardId)));

  it("never repeats a summary", () => {
    const all = allMeanings.flatMap((m) => [m.upright.summary, m.reversed.summary]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("looks meanings up by card id", () => {
    expect(getMeaning("the-star").upright.summary.length).toBeGreaterThan(0);
    expect(() => getMeaning("nope")).toThrow(UnknownCardError);
  });
});
