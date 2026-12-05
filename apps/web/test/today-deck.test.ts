import { describe, expect, it } from "vitest";
import { todayDeck } from "../src/cards";

// Spec §8.2: a change of deck counts from the next draw, so Today names today's card by the deck it was drawn from.
describe("todayDeck", () => {
  it("names today's draw by its own deck once it has started, whatever the next draw uses", () => {
    expect(todayDeck({ deck: "astro" }, "astro_marseille")).toBe("astro");
    expect(todayDeck({ deck: "astro_marseille" }, "astro")).toBe("astro_marseille");
  });
  it("names the next draw's deck when nothing is drawn yet", () => {
    expect(todayDeck(null, "astro_marseille")).toBe("astro_marseille");
    expect(todayDeck(null, undefined)).toBeUndefined();
  });
});
