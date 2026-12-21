import { describe, expect, it } from "vitest";
import { allMeanings, bond, readSpread, spreadFacts } from "../src/index";
import { zhMeanings } from "../src/zh/index";
import { marseilleMeanings } from "../src/marseille/index";
import { marseilleZhMeanings } from "../src/marseille/zh/index";
import { oracleMeanings } from "../src/oracle/index";
import { oracleZhMeanings } from "../src/oracle/zh/index";

const banned = /\bwill (happen|come|get|find)\b|\bdefinitely\b|\bguarantee/i;

describe("questions to sit with", () => {
  it("every tarot card has one, in both languages and both sets", () => {
    for (const set of [allMeanings, zhMeanings, marseilleMeanings, marseilleZhMeanings]) {
      for (const m of set) {
        expect(m.reflect, m.cardId).toBeTruthy();
        expect(m.reflect!.length, m.cardId).toBeLessThanOrEqual(200);
        expect(m.reflect, m.cardId).toMatch(/[?？]$/);
      }
    }
  });

  it("every oracle card has an affirmation and a question, in both languages", () => {
    for (const set of [oracleMeanings, oracleZhMeanings]) {
      for (const m of set) {
        expect(m.affirmation.length, m.cardId).toBeGreaterThan(4);
        expect(m.affirmation.length, m.cardId).toBeLessThanOrEqual(140);
        expect(m.reflect, m.cardId).toMatch(/[?？]$/);
      }
    }
    for (const m of oracleZhMeanings) expect(`${m.affirmation}${m.reflect}`, m.cardId).not.toMatch(/[A-Za-z]/);
  });

  it("never predicts", () => {
    for (const m of [...allMeanings, ...oracleMeanings]) expect(`${m.reflect}`, m.cardId).not.toMatch(banned);
  });
});

describe("reading the spread", () => {
  const up = (cardId: string) => ({ cardId, reversed: false });

  it("finds the lead and missing element, the climb and no Major note in Three pairs", () => {
    const cards = ["the-tower", "five-of-swords", "the-star", "two-of-cups", "the-sun", "ace-of-wands"].map(up);
    const majorsFirst = [cards[0]!, cards[2]!, cards[4]!, cards[1]!, cards[3]!, cards[5]!];
    const r = readSpread(majorsFirst, { mixed: false });
    expect(r.counts).toEqual({ fire: 3, water: 1, air: 2, earth: 0 });
    expect(r.notes).toEqual([{ kind: "elements", lead: "fire", missing: "earth" }, { kind: "climb" }]);
  });

  it("notes Majors only when they came from the same pool, and caps at three notes", () => {
    const cards = [
      { cardId: "the-world", reversed: true },
      { cardId: "judgement", reversed: true },
      { cardId: "the-moon", reversed: true },
      { cardId: "five-of-cups", reversed: false },
      { cardId: "five-of-wands", reversed: false }
    ];
    const r = readSpread(cards, { mixed: true });
    expect(r.notes.map((n) => n.kind)).toEqual(["elements", "majors", "fall"]); // the repeated Five is the fourth, so it is left out
  });

  it("says nothing about fewer than three cards", () => {
    expect(readSpread([up("the-fool")], { mixed: true }).notes).toEqual([]);
    expect(spreadFacts([up("the-fool")], { mixed: true })).toEqual([]);
  });

  it("counts reversals and court cards", () => {
    const cards = [
      { cardId: "king-of-cups", reversed: true },
      { cardId: "queen-of-wands", reversed: true },
      { cardId: "page-of-swords", reversed: false },
      { cardId: "eight-of-pentacles", reversed: false }
    ];
    expect(readSpread(cards, { mixed: true }).notes.map((n) => n.kind)).toEqual(["reversed", "courts"]);
  });

  it("names how two elements get along", () => {
    expect(bond("fire", "fire")).toBe("same");
    expect(bond("air", "fire")).toBe("support");
    expect(bond("earth", "water")).toBe("support");
    expect(bond("water", "fire")).toBe("tension");
    expect(bond("air", "earth")).toBe("tension");
    expect(bond("fire", "earth")).toBe("neutral");
  });

  it("gives the paid writer plain facts", () => {
    const facts = spreadFacts(["the-tower", "the-star", "the-sun", "five-of-swords", "two-of-cups", "ace-of-wands"].map(up), { mixed: false });
    expect(facts[0]).toBe("Elements: Fire 3, Water 1, Air 2, Earth 0.");
    expect(facts).toContain("Fire leads. Earth is missing.");
  });
});
