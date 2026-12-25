import { describe, expect, it } from "vitest";
import { app } from "../../../packages/copy/src/app";
import { sharePositions } from "../lib/share/input";

const words = app as unknown as Record<string, { default: string }>;
const t = Object.assign((k: string) => words[k]!.default, { locale: "en" as const }) as Parameters<typeof sharePositions>[2];
const c = (cardId: string, orientation = "upright") => ({ cardId, orientation });
const reading = (over: object) => over as unknown as Parameters<typeof sharePositions>[0];

describe("sharePositions", () => {
  // Reported 24 Dec: an Astro Marseille reading was shared with English names and the same drawing on every card.
  it("shares an Astro Marseille card as it's printed", () => {
    const out = sharePositions(reading({ spread: "three", deck: "astro_marseille", decks: [{ stage: "majors", cards: [c("the-star"), c("the-hermit"), c("le-consultant")] }, { stage: "minors", cards: [c("nine-of-swords"), c("three-of-swords", "reversed"), c("ace-of-swords")] }] }), ["Past", "Present", "Future"], t);
    expect(out.map((p) => p.name)).toEqual(["Past", "Present", "Future"]);
    expect(out[0]!.cards[0]).toEqual({ id: "the-star", deck: "marseille", numeral: "XVII", name: "L'Étoile", sub: "The Star", reversed: false });
    expect(out[1]!.cards[1]).toMatchObject({ id: "three-of-swords", numeral: "III", reversed: true });
    expect(out[2]!.cards[0]).not.toHaveProperty("sub"); // its title is its only name
  });
  it("shares Astro's own cards, oracle cards, and all ten of a Celtic Cross", () => {
    expect(sharePositions(reading({ spread: "one", deck: "astro", decks: [{ stage: "single", cards: [c("the-sun")] }] }), [], t)).toEqual([{ name: null, cards: [{ id: "the-sun", deck: "astro", numeral: "XIX", name: "The Sun", reversed: false }] }]);
    expect(sharePositions(reading({ spread: "oracle_one", deck: "astro_oracle", decks: [{ stage: "oracle", cards: [c("oracle-joy")] }] }), [], t)[0]!.cards[0]).toMatchObject({ id: "oracle-joy", deck: "oracle", name: "Joy" });
    expect(sharePositions(reading({ spread: "one", deck: "astro", decks: [{ stage: "single", cards: Array.from({ length: 10 }, () => c("the-sun")) }] }), [], t)).toHaveLength(10);
  });
});
