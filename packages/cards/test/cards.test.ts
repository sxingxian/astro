import { describe, expect, it } from "vitest";
import { allCards, getCard, majors, minors, UnknownCardError } from "../src/index";

describe("card catalogue", () => {
  it("has 78 cards: 22 majors and 56 minors", () => {
    expect(allCards).toHaveLength(78);
    expect(majors).toHaveLength(22);
    expect(minors).toHaveLength(56);
  });

  it("has unique kebab-case ids", () => {
    const ids = allCards.map((c) => c.id);
    expect(new Set(ids).size).toBe(78);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("numbers the majors 0 to 21 in order", () => {
    expect(majors.map((c) => c.number)).toEqual(Array.from({ length: 22 }, (_, i) => i));
    expect(majors.every((c) => c.arcana === "major" && c.suit === null)).toBe(true);
  });

  it("has 14 cards numbered 1 to 14 in each suit", () => {
    for (const suit of ["wands", "cups", "swords", "pentacles"] as const) {
      const inSuit = minors.filter((c) => c.suit === suit);
      expect(inSuit.map((c) => c.number)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    }
  });

  it("maps suits to elements", () => {
    const element = (suit: string) => minors.find((c) => c.suit === suit)?.element;
    expect([element("wands"), element("cups"), element("swords"), element("pentacles")]).toEqual(["fire", "water", "air", "earth"]);
  });

  it("describes The Star", () => {
    const star = getCard("the-star");
    expect(star).toMatchObject({ name: "The Star", element: "air", numeral: "XVII", number: 17, arcana: "major" });
  });

  it("uses the agreed ids for clarifier examples", () => {
    expect(getCard("ace-of-cups").number).toBe(1);
    expect(getCard("king-of-pentacles").number).toBe(14);
    expect(getCard("wheel-of-fortune").numeral).toBe("X");
    expect(getCard("page-of-wands").number).toBe(11);
  });

  it("throws UnknownCardError for an unknown id", () => {
    expect(() => getCard("nope")).toThrow(UnknownCardError);
  });

  it("gives every card exactly three non-empty keywords", () => {
    for (const card of allCards) {
      expect(card.keywords).toHaveLength(3);
      for (const k of card.keywords) expect(k.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("Chinese names", () => {
  it("names all 78 cards in Chinese, each once, with three keywords", async () => {
    const { cardKeywords, cardName } = await import("../src/index");
    const names = allCards.map((c) => cardName(c.id, "zh"));
    expect(new Set(names).size).toBe(78);
    for (const [i, n] of names.entries()) expect(n, allCards[i]!.id).toMatch(/^\p{Script=Han}+$/u);
    for (const c of allCards) expect(cardKeywords(c.id, "zh").every((k) => /^\p{Script=Han}+$/u.test(k)), c.id).toBe(true);
    expect([cardName("the-fool", "zh"), cardName("ace-of-cups", "zh"), cardName("queen-of-swords", "zh"), cardName("the-star")]).toEqual(["愚者", "圣杯王牌", "宝剑王后", "The Star"]);
  });
});

describe("Medieval Feathers deck", () => {
  it("holds Astro's 78 plus the two extras, which are never in the sealed deck", async () => {
    const { deckCards, inDeck } = await import("../src/index");
    expect(deckCards("medieval_feathers")).toHaveLength(80);
    expect(deckCards("astro")).toHaveLength(78);
    expect(allCards.some((c) => c.id === "la-foundre")).toBe(false);
    expect(inDeck("medieval_feathers", "le-consultant")).toBe(true);
    expect(inDeck("astro", "le-consultant")).toBe(false);
    expect(getCard("la-foundre").arcana).toBe("major");
  });

  it("numbers cards in Marseille order", async () => {
    const { deckNumeral } = await import("../src/index");
    const n = (id: string) => deckNumeral("medieval_feathers", getCard(id));
    expect([n("justice"), n("strength"), n("the-emperor"), n("the-fool"), n("la-foundre"), n("four-of-cups"), n("king-of-cups")]).toEqual(["VIII", "XI", "IIII", "", "", "IIII", ""]);
    expect(deckNumeral("astro", getCard("justice"))).toBe("XI");
  });
});
