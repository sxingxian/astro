import { deckCards } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { marseilleMeaning, marseilleMeanings } from "../src/marseille/index";
import { marseilleMeaningIn, marseilleZhMeanings } from "../src/marseille/zh/index";
import { meaningIn } from "../src/zh/index";
import { chineseChecks, MARSEILLE_ZH_CLARIFIER } from "./checks";

// Astro Marseille's meanings in Chinese, shaped like its English and within the editor's limits.

const ids = (list: readonly { cardId: string }[]) => list.map((m) => m.cardId).sort();

describe("Astro Marseille meanings in Chinese", () => {
  // enabled in Task 3c once all 80 cards are ported
  it.skip("covers the deck's 80 cards, each once", () => {
    expect(ids(marseilleZhMeanings)).toEqual(deckCards("astro_marseille").map((c) => c.id).sort());
  });

  it("has exactly the cards the English has", () => {
    expect(ids(marseilleZhMeanings)).toEqual(ids(marseilleMeanings));
  });

  for (const zh of marseilleZhMeanings) describe(zh.cardId, () => chineseChecks(zh, marseilleMeaning(zh.cardId), MARSEILLE_ZH_CLARIFIER));

  it("never repeats a summary", () => {
    const all = marseilleZhMeanings.flatMap((m) => [m.upright.summary, m.reversed.summary]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("looks meanings up by language, apart from Astro's", () => {
    expect(marseilleMeaningIn("justice", "en")).toBe(marseilleMeaning("justice"));
    expect(marseilleMeaningIn("justice", "zh").upright.summary).toBe("公正清晰地衡量应得之物");
    expect(marseilleMeaningIn("justice", "zh")).not.toBe(meaningIn("justice", "zh"));
    expect(() => marseilleMeaningIn("nope", "zh")).toThrow();
  });
});
