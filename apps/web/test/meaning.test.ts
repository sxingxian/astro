import { getMeaning } from "@astro/meanings";
import { marseilleMeaning } from "@astro/meanings/marseille";
import { describe, expect, it } from "vitest";
import { meaningFor } from "../src/meaning";

// What useMeaning(deck) reads: the Marseille set for Astro Marseille draws and logged Medieval Feathers draws (spec
// §8.4), with the owner's "marseille." overrides; Astro's set, with its own overrides, for everything else.
const overrides = { "marseille.justice.upright.summary": "Marseille, edited.", "justice.upright.summary": "Astro, edited." };
const justice = (deck?: "astro" | "astro_marseille" | "medieval_feathers") => meaningFor(deck, overrides, getMeaning, marseilleMeaning)("justice");

describe("useMeaning's meanings", () => {
  it("reads Astro Marseille and Medieval Feathers cards from the Marseille set, with its overrides", () => {
    for (const deck of ["astro_marseille", "medieval_feathers"] as const) {
      expect(justice(deck).upright.summary).toBe("Marseille, edited.");
      expect(justice(deck).upright.body).toEqual(marseilleMeaning("justice").upright.body);
      expect(justice(deck).reversed).toEqual(marseilleMeaning("justice").reversed);
    }
    expect(marseilleMeaning("justice").upright.body).not.toEqual(getMeaning("justice").upright.body);
  });

  it("leaves Astro's deck unchanged", () => {
    for (const deck of ["astro", undefined] as const) {
      expect(justice(deck).upright.summary).toBe("Astro, edited.");
      expect(justice(deck).upright.body).toEqual(getMeaning("justice").upright.body);
    }
  });
});
