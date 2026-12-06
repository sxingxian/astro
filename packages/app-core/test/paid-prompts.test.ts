import { describe, expect, it } from "vitest";
import { checker1Prompt, checker2Prompt, revisePrompt, SAFETY_RULES, writerPrompt, type DrawnForPrompt } from "../src/paid/prompts";

const cards: DrawnForPrompt[] = [
  { position: "past", role: "major", cardId: "major-17", name: "The Star", orientation: "upright", meaning: "Hope after a hard stretch." },
  { position: "past", role: "clarifier", cardId: "cups-6", name: "Six of Cups", orientation: "reversed", meaning: "Letting the past rest." }
];
const draft = { paragraphs: ["The Star says hope."], closing: "What next?" };
const all = (p: { system: string; user: string }) => `${p.system}\n${p.user}`;

describe("prompts", () => {
  it("gives the writer the question, each card as drawn and Astro's meaning for exactly those cards, and the safety rules", () => {
    const p = writerPrompt("Will the new role suit me?", cards);
    expect(p.user).toContain("Will the new role suit me?");
    for (const c of cards) {
      expect(p.user).toContain(c.name);
      expect(p.user).toContain(c.meaning);
    }
    expect(p.user).toContain("reversed");
    expect(p.system).toContain(SAFETY_RULES);
    expect(p.system).toMatch(/"paragraphs"/);
    expect(p.system).toMatch(/declined/);
  });

  it("never puts anything but the question and the cards in a prompt", () => {
    const p = writerPrompt("q", cards);
    expect(all(p)).not.toMatch(/@|user_id|email/i);
    expect(Object.keys(p).sort()).toEqual(["system", "user"]);
  });

  it("asks each checker only its own job: checker 1 cards and orientations, checker 2 meanings and safety", () => {
    const c1 = checker1Prompt(cards, draft);
    expect(c1.system).toMatch(/orientation/i);
    expect(c1.system).not.toContain(SAFETY_RULES);
    expect(c1.user).toContain("The Star says hope.");
    expect(c1.user).not.toContain(cards[0]!.meaning);
    const c2 = checker2Prompt(cards, draft);
    expect(c2.system).toContain(SAFETY_RULES);
    expect(c2.user).toContain(cards[0]!.meaning);
    expect(all(c1) + all(c2)).toMatch(/"pass"/);
  });

  it("gives the writer its draft and every issue when revising", () => {
    const p = revisePrompt("q", cards, draft, ["Names the Tower, which wasn't drawn."]);
    expect(p.user).toContain("The Star says hope.");
    expect(p.user).toContain("Names the Tower, which wasn't drawn.");
  });
});

describe("own-deck draws", () => {
  it("tells the writer the person drew the cards from their own deck, only when they did", () => {
    expect(writerPrompt("q", cards, true).user).toContain("from their own physical deck");
    expect(writerPrompt("q", cards).user).not.toContain("own physical deck");
    expect(revisePrompt("q", cards, { paragraphs: ["a"], closing: "b" }, ["x"], true).user).toContain("from their own physical deck");
  });

  it("asks for a general reading when no question was asked (7 Dec)", () => {
    for (const q of ["", "  "]) {
      const user = writerPrompt(q, cards, true).user;
      expect(user).toMatch(/^No question was asked: give a general reading of the spread as a whole\./);
      expect(user).not.toContain("Question:");
    }
    expect(revisePrompt("", cards, { paragraphs: ["a"], closing: "b" }, ["x"], true).user).toMatch(/^No question was asked/);
    expect(writerPrompt("Will it rain?", cards).user).toMatch(/^Question: Will it rain\?/);
  });
});

describe("prompts in Chinese (Plan 5 Part 4a)", () => {
  const zhCards: DrawnForPrompt[] = [{ position: "single", role: "card", cardId: "the-star", name: "星星", alias: "The Star", orientation: "upright", meaning: "艰难之后的希望与复苏。" }];
  const draft = { paragraphs: ["星星带来希望。"], closing: "什么让你感到被指引？" };

  it("tells the writer to write Simplified Chinese with Chinese card names, whatever language the question is in", () => {
    const p = writerPrompt("Will the new role suit me?", zhCards, false, "zh");
    expect(p.system).toContain("in Simplified Chinese (简体中文)");
    expect(p.system).toContain("even if the question is in English");
    expect(p.system).not.toContain("British English");
    expect(p.user).toContain("- The card: 星星 (The Star), upright. Astro's meaning: 艰难之后的希望与复苏。");
    expect(revisePrompt("q", zhCards, draft, ["x"], false, "zh").system).toContain("Simplified Chinese");
  });

  it("tells both checkers the reading is in Chinese and to fail any other language", () => {
    for (const p of [checker1Prompt(zhCards, draft, undefined, "zh"), checker2Prompt(zhCards, draft, undefined, "zh")]) {
      expect(p.system).toContain("written in Simplified Chinese");
      expect(p.system).toContain("isn't in Simplified Chinese");
      expect(p.user).toContain("星星 (The Star)");
    }
  });

  it("leaves English readings exactly as before", () => {
    expect(writerPrompt("q", cards).system).toBe(writerPrompt("q", cards, false, "en").system);
    expect(writerPrompt("q", cards).system).toContain("British English");
    expect(checker1Prompt(cards, { paragraphs: ["x"], closing: "y" }).system).not.toContain("Chinese");
  });
});

describe("prompts for a Medieval Feathers draw", () => {
  const mf: DrawnForPrompt[] = cards.map((c) => ({ ...c, alias: c.role === "major" ? "L'Étoile" : "Six de Coupes", fromDeck: "medieval_feathers" }));

  it("gives the writer and both checkers the deck line and each card's deck title", () => {
    for (const p of [writerPrompt("q", mf), checker1Prompt(mf, draft), checker2Prompt(mf, draft)]) {
      expect(p.user).toContain("Medieval Feathers Tarot");
      expect(p.user).toContain("don't use the deck's guidebook");
      expect(p.user).toContain("The Star (L'Étoile)");
    }
  });

  it("says nothing about a deck for Astro's own cards", () => {
    for (const p of [writerPrompt("q", cards), checker1Prompt(cards, draft), checker2Prompt(cards, draft)]) expect(all(p)).not.toMatch(/Medieval Feathers|Marseille/);
  });
});
