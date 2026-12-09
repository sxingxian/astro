import { describe, expect, it } from "vitest";
import { firstSentence, fitText, shareLayout, type ShareInput, type ShareItem } from "../lib/share/layout";

const measure = (t: string) => t.length * 20;
const Q = "What should I focus on as the year ends?";
const LINES = ["Your path asks for patience.", "Rest is the work now."];

const three = (over: Partial<ShareInput> = {}): ShareInput => ({
  label: "From my own deck",
  date: "30 Nov 2026",
  positions: [
    { name: "Past", cards: [{ name: "The Chariot", reversed: false }, { name: "Eight of Wands", reversed: false }] },
    { name: "Present", cards: [{ name: "The Hermit", reversed: false }, { name: "Four of Swords", reversed: false }] },
    { name: "Future", cards: [{ name: "Strength", reversed: true }, { name: "Queen of Cups", reversed: false }] }
  ],
  question: Q,
  lines: LINES,
  verified: true,
  host: "astroapp.midnightpoetry.studio",
  copy: { invite: "Draw your own card, free", fair: "A fair shuffle you can check" },
  ...over
});
const texts = (items: ShareItem[]) => items.filter((i): i is Extract<ShareItem, { kind: "text" }> => i.kind === "text").map((i) => i.text).join("\n");

describe("shareLayout", () => {
  it("square is 1080 by 1080 and story is 1080 by 1920", () => {
    expect(shareLayout(three(), { shape: "square", question: false, lines: false }, measure)).toMatchObject({ width: 1080, height: 1080 });
    expect(shareLayout(three(), { shape: "story", question: false, lines: false }, measure)).toMatchObject({ width: 1080, height: 1920 });
  });

  it("leaves the question and reading lines out unless ticked", () => {
    for (const shape of ["story", "square"] as const) {
      const off = texts(shareLayout(three(), { shape, question: false, lines: false }, measure).items);
      expect(off).not.toContain("focus on");
      for (const l of LINES) expect(off).not.toContain(l.slice(0, 10));
      const q = texts(shareLayout(three(), { shape, question: true, lines: false }, measure).items);
      expect(q).toContain("focus on");
      for (const l of LINES) expect(q).not.toContain(l.slice(0, 10));
      const l = texts(shareLayout(three(), { shape, question: false, lines: true }, measure).items);
      expect(l).not.toContain("focus on");
      expect(l).toContain("patience");
    }
  });

  it("never shows the fair-shuffle line for an own-deck draw", () => {
    for (const shape of ["story", "square"] as const) {
      expect(texts(shareLayout(three({ verified: false }), { shape, question: true, lines: true }, measure).items)).not.toContain("fair shuffle");
      expect(texts(shareLayout(three({ verified: true }), { shape, question: false, lines: false }, measure).items)).toContain("fair shuffle");
    }
  });

  it("keeps a 280-character question and long card names inside the margins", () => {
    const long = "Why ".repeat(70).trim();
    const huge = three({
      question: long,
      lines: ["A".repeat(400), "B ".repeat(200)],
      positions: three().positions.map((p) => ({ ...p, cards: p.cards.map((c) => ({ ...c, name: "Queen of Pentacles and Some More Words" })) }))
    });
    for (const shape of ["story", "square"] as const) {
      const out = shareLayout(huge, { shape, question: true, lines: true }, measure);
      for (const it of out.items) {
        if (it.kind === "text") {
          const w = measure(it.text);
          const left = it.align === "left" ? it.x : it.align === "center" ? it.x - w / 2 : it.x - w;
          expect(left, it.text).toBeGreaterThanOrEqual(72);
          expect(left + w, it.text).toBeLessThanOrEqual(out.width - 72);
          expect(it.y).toBeGreaterThanOrEqual(72);
          expect(it.y).toBeLessThanOrEqual(out.height - 72);
        } else if (it.kind === "card") {
          expect(it.x).toBeGreaterThanOrEqual(72);
          expect(it.x + it.w).toBeLessThanOrEqual(out.width - 72);
          expect(it.y + it.h).toBeLessThanOrEqual(out.height - 72);
        }
      }
      const qLines = out.items.filter((i) => i.kind === "text" && i.text.includes("Why"));
      expect(qLines.length).toBeGreaterThan(0);
      expect(qLines.length).toBeLessThanOrEqual(4);
      expect((qLines.at(-1) as { text: string }).text.endsWith("…")).toBe(true);
    }
  });

  it("turns reversed cards", () => {
    const cards = shareLayout(three(), { shape: "square", question: false, lines: false }, measure).items.filter((i) => i.kind === "card");
    expect(cards).toHaveLength(6);
    expect(cards.filter((c) => c.kind === "card" && c.reversed).map((c) => (c as { name: string }).name)).toEqual(["Strength"]);
  });

  it("lays out one card", () => {
    const one = three({ label: "Today's card", positions: [{ name: null, cards: [{ name: "The Star", reversed: false }] }], question: null, lines: ["Hope returns."] });
    const out = shareLayout(one, { shape: "story", question: true, lines: true }, measure);
    expect(out.items.filter((i) => i.kind === "card")).toHaveLength(1);
    expect(texts(out.items)).toContain("Hope returns.");
  });
});

describe("fitText", () => {
  it("wraps on spaces and cuts the last line with an ellipsis", () => {
    const lines = fitText("one two three four five six", 200, 2, "x", measure);
    expect(lines).toEqual(["one two", "three…"]);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(200);
  });
  it("breaks a word longer than the line", () => {
    for (const l of fitText("A".repeat(50), 200, 3, "x", measure)) expect(measure(l)).toBeLessThanOrEqual(200);
  });
});

describe("firstSentence", () => {
  it("keeps the first full sentence", () => {
    expect(firstSentence("Something ended. Then more.")).toBe("Something ended.");
    expect(firstSentence("你曾经的一次跃出推动了许多事。接下来还有更多。")).toBe("你曾经的一次跃出推动了许多事。");
    expect(firstSentence("No full stop here")).toBe("No full stop here");
  });

  it("adds the guidance card as one gold line under the cards, in both shapes, and nothing without one", () => {
    for (const shape of ["story", "square"] as const) {
      const out = shareLayout(three({ guidance: "Advice · Patience" }), { shape, question: false, lines: false }, measure);
      const line = out.items.find((i) => i.kind === "text" && i.text === "ADVICE · PATIENCE");
      expect(line, shape).toMatchObject({ color: "#E9B44C" });
      expect(texts(shareLayout(three(), { shape, question: false, lines: false }, measure).items)).not.toContain("PATIENCE");
    }
  });
});
