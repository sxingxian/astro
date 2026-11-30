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
});
