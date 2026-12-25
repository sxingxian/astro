import { describe, expect, it } from "vitest";
import { firstSentence, fitText, horizonOf, shareLayout, type ShareCard, type ShareInput, type ShareItem } from "../lib/share/layout";

const measure = (t: string) => t.length * 20;
const Q = "What should I focus on as the year ends?";
const LINES = ["Your path asks for patience.", "Rest is the work now."];

const card = (name: string, reversed = false): ShareCard => ({ id: "the-star", deck: "astro", name, reversed });
const three = (over: Partial<ShareInput> = {}): ShareInput => ({
  label: "From my own deck",
  date: "30 Nov 2026",
  positions: [
    { name: "Past", cards: [card("The Chariot"), card("Eight of Wands")] },
    { name: "Present", cards: [card("The Hermit"), card("Four of Swords")] },
    { name: "Future", cards: [card("Strength", true), card("Queen of Cups")] }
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
    expect(cards.filter((c) => c.kind === "card" && c.card.reversed).map((c) => (c as { card: ShareCard }).card.name)).toEqual(["Strength"]);
  });

  it("keeps the cards above the world, never on top of each other, and larger than a thumbnail", () => {
    const n = (count: number) => three({ positions: Array.from({ length: count }, (_, i) => ({ name: `Position ${i}`, cards: [card("The Star")] })) });
    for (const input of [three(), three({ guidance: "Advice · Patience" }), n(1), n(3), n(5), n(10)])
      for (const shape of ["story", "square"] as const)
        for (const on of [false, true]) {
          const cards = shareLayout(input, { shape, question: on, lines: on }, measure).items.filter((i) => i.kind === "card");
          for (const [i, a] of cards.entries()) {
            expect(a.y + a.h).toBeLessThan(horizonOf(shape));
            expect(a.w).toBeGreaterThanOrEqual(on ? 90 : 150);
            for (const b of cards.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
          }
        }
  });

  it("lays out one card", () => {
    const one = three({ label: "Today's card", positions: [{ name: null, cards: [card("The Star")] }], question: null, lines: ["Hope returns."] });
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
      const line = out.items.find((i) => i.kind === "text" && i.text === "Advice · Patience");
      expect(line, shape).toMatchObject({ color: "#E9B44C" });
      expect(texts(shareLayout(three(), { shape, question: false, lines: false }, measure).items)).not.toContain("Patience");
    }
  });
});

describe("shareLayout, Zi Wei month", () => {
  const month = (zh = false): ShareInput => ({
    label: zh ? "我的这个月 · 紫微斗数" : "My month · 紫微斗数",
    date: zh ? "农历11月 · 2026年12月20日 – 2027年1月17日" : "Lunar month 11 · 20 Dec 2026 – 17 Jan 2027",
    positions: [],
    question: null,
    lines: [],
    verified: false,
    host: "astroapp.midnightpoetry.studio",
    copy: { invite: zh ? "在自己的命盘里看这个月，免费" : "Find this month in your own chart, free", fair: "" },
    ziwei: {
      spot: [1, 1],
      cellTop: "官禄",
      cellSub: zh ? "乙巳" : "CAREER",
      month: "冬月",
      monthSub: zh ? "农历11月" : "Lunar month 11",
      title: zh ? "官禄" : "Career",
      titleAlt: zh ? "乙巳" : "官禄",
      stars: zh ? "此宫没有主星，借对宫的廉贞 · 贪狼" : "No main star · borrows Lian Zhen · Tan Lang",
      chips: [{ mark: "lu", text: zh ? "化禄 → 田宅" : "Abundance → Home" }, { mark: "ji", text: zh ? "化忌 → 父母" : "Friction → Parents" }],
      lines: [
        { label: "Focus", text: "Work asks for steadiness this month. Keep going." },
        { label: "Help", text: "Home is where support comes from. Lean on it." },
        { label: "Watch", text: "Go gently with parents and elders. Listen first." }
      ]
    }
  });
  const shapes = ["story", "square"] as const;

  it("lights only this month's palace, in its real place, with twelve cells round the edge", () => {
    for (const shape of shapes) {
      const cells = shareLayout(month(), { shape, question: false, lines: false }, measure).items.filter((i) => i.kind === "cell");
      expect(cells).toHaveLength(12);
      const lit = cells.filter((c) => c.kind === "cell" && c.lit);
      expect(lit).toHaveLength(1);
      const first = cells[0] as Extract<ShareItem, { kind: "cell" }>;
      expect(lit[0]).toMatchObject({ x: first.x, y: first.y });
    }
  });

  it("leaves Focus, Help and Watch out unless lines are ticked, and shows only their first sentence", () => {
    for (const shape of shapes) {
      expect(texts(shareLayout(month(), { shape, question: false, lines: false }, measure).items)).not.toContain("steadiness");
      const on = texts(shareLayout(month(), { shape, question: false, lines: true }, measure).items);
      expect(on).toContain("FOCUS");
      expect(on.replace(/\n/g, " ")).toContain("steadiness");
      expect(on).not.toContain("Keep going");
    }
  });

  it("keeps everything inside the margins in both shapes, both languages, lines on and off", () => {
    for (const zh of [false, true])
      for (const shape of shapes)
        for (const lines of [false, true]) {
          const out = shareLayout(month(zh), { shape, question: false, lines }, measure);
          for (const it of out.items) {
            expect(it.y).toBeGreaterThanOrEqual(0);
            expect(it.y).toBeLessThanOrEqual(out.height - 40);
            if (it.kind === "cell" || it.kind === "chip") {
              expect(it.x).toBeGreaterThanOrEqual(72);
              expect(it.x + it.w).toBeLessThanOrEqual(1080 - 72 + 0.5);
              expect(it.y + it.h).toBeLessThanOrEqual(out.height - 72);
            }
          }
          expect(texts(out.items)).toContain("astroapp.midnightpoetry.studio");
          expect(texts(out.items)).not.toContain("fair shuffle");
        }
  });

  it("has nowhere to put birth details", () => {
    const keys = Object.keys(month().ziwei!);
    for (const k of ["solarDate", "hour", "birth", "name", "palaces", "calcAs"]) expect(keys).not.toContain(k);
  });

  it("shrinks long English names to fit inside the lit cell and the middle", () => {
    const sized = (t: string, f: string) => t.length * Number(/(\d+)px/.exec(f)![1]) * 0.6;
    const plain = month();
    plain.ziwei = { ...plain.ziwei!, cellTop: "Inner life", cellSub: "福德", month: "Leap month 11", monthSub: "闰冬月" };
    for (const shape of shapes) {
      const items = shareLayout(plain, { shape, question: false, lines: false }, sized).items;
      const cell = items.find((i) => i.kind === "cell" && i.lit) as Extract<ShareItem, { kind: "cell" }>;
      const text = (s: string) => items.find((i) => i.kind === "text" && i.text === s) as Extract<ShareItem, { kind: "text" }>;
      expect(sized("Inner life", text("Inner life").font)).toBeLessThanOrEqual(cell.w * 0.84);
      expect(sized("Leap month 11", text("Leap month 11").font)).toBeLessThanOrEqual(cell.w * 2);
    }
  });
});
