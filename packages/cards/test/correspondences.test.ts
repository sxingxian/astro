import { describe, expect, it } from "vitest";
import { allCards, correspondence, rootOf } from "../src/index";

describe("card details (professional reader plan, Part 4)", () => {
  it("follows the tradition for Majors, decans and courts", () => {
    expect(correspondence("the-star")).toEqual({ element: "air", number: { value: 17, root: 8 }, astrology: { sign: "aquarius" }, court: null });
    expect(correspondence("the-sun")).toMatchObject({ number: { value: 19, root: 1 }, astrology: { planet: "sun" } });
    expect(correspondence("the-fool")).toMatchObject({ number: { value: 0, root: 0 }, astrology: { planet: "uranus" } });
    expect(correspondence("two-of-cups")).toEqual({ element: "water", number: { value: 2, root: 2 }, astrology: { planet: "venus", sign: "cancer" }, court: null });
    expect(correspondence("ten-of-swords").astrology).toEqual({ planet: "sun", sign: "gemini" });
    expect(correspondence("five-of-pentacles").astrology).toEqual({ planet: "mercury", sign: "taurus" });
    expect(correspondence("ace-of-wands")).toMatchObject({ number: { value: 1, root: 1 }, astrology: null });
    expect(correspondence("knight-of-cups")).toEqual({ element: "water", number: null, astrology: null, court: { rank: "knight", element: "fire" } });
    expect(correspondence("page-of-pentacles").court).toEqual({ rank: "page", element: "earth" });
  });

  it("has an entry for every card, and nothing for the extras' missing parts", () => {
    for (const c of allCards) expect(() => correspondence(c.id)).not.toThrow();
    expect(correspondence("la-foundre")).toEqual({ element: "fire", number: null, astrology: null, court: null });
  });

  it("reduces numbers to one digit", () => {
    expect([0, 9, 10, 13, 19, 21].map(rootOf)).toEqual([0, 9, 1, 4, 1, 3]);
  });
});
