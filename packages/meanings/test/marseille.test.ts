import { deckCards, inDeck, UnknownCardError } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { applyOverrides } from "../src/fields";
import { getMeaning } from "../src/index";
import { marseilleMeaning, marseilleMeanings } from "../src/marseille/index";
import { englishChecks } from "./checks";

// Astro Marseille's own meanings: a second set beside Astro's, held to the same house rules.

const deck = deckCards("astro_marseille");
const trumps = new Set(deck.filter((c) => c.arcana === "major").map((c) => c.id));
const ids = marseilleMeanings.map((m) => m.cardId);

describe("Astro Marseille meanings", () => {
  // enabled in Task 3c once all 80 cards are ported
  it.skip("covers the deck's 80 cards, each once", () => {
    expect([...ids].sort()).toEqual(deck.map((c) => c.id).sort());
  });

  it("has the 22 trumps and the two extras, each once, and only the deck's cards", () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => trumps.has(id)).sort()).toEqual([...trumps].sort());
    for (const id of ids) expect(inDeck("astro_marseille", id), id).toBe(true);
  });

  for (const m of marseilleMeanings) describe(m.cardId, () => englishChecks(m, trumps.has(m.cardId)));

  it("never repeats a summary", () => {
    const all = marseilleMeanings.flatMap((m) => [m.upright.summary, m.reversed.summary]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("looks meanings up by card id, apart from Astro's", () => {
    expect(marseilleMeaning("justice").upright.summary).toBe("A clear, fair weighing of what is due");
    expect(marseilleMeaning("justice")).not.toBe(getMeaning("justice"));
    expect(() => marseilleMeaning("nope")).toThrow(UnknownCardError);
  });
});

describe("applyOverrides() with a prefix", () => {
  it("reads Marseille overrides under marseille.<cardId>.<field>", () => {
    const justice = marseilleMeaning("justice");
    const out = applyOverrides(justice, { "marseille.justice.upright.summary": "X", "marseille.justice.reversed.body": "One.\n\nTwo." }, "marseille.");
    expect(out.upright.summary).toBe("X");
    expect(out.reversed.body).toEqual(["One.", "Two."]);
  });

  it("ignores Astro's keys under a prefix, and prefixed keys without one", () => {
    const justice = marseilleMeaning("justice");
    expect(applyOverrides(justice, { "justice.upright.summary": "X" }, "marseille.").upright.summary).toBe(justice.upright.summary);
    expect(applyOverrides(justice, { "marseille.justice.upright.summary": "X" }).upright.summary).toBe(justice.upright.summary);
    expect(applyOverrides(justice, { "justice.upright.summary": "X" }).upright.summary).toBe("X");
  });
});
