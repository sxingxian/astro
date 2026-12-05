import { allCards, cardName, deckExtras } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { pairText } from "../src/compose";
import { getMeaning } from "../src/index";
import { meaningIn, zhMeanings } from "../src/zh/index";
import { ASTRO_ZH_CLARIFIER, chineseChecks } from "./checks";

// Plan 5 Part 4a: every card's meaning in Chinese, shaped like the English and within the editor's limits.

describe("Chinese meanings", () => {
  it("covers the 78 cards and the two extras, each once", () => {
    expect(zhMeanings.map((m) => m.cardId).sort()).toEqual([...allCards, ...deckExtras].map((c) => c.id).sort());
  });

  for (const zh of zhMeanings) describe(zh.cardId, () => chineseChecks(zh, getMeaning(zh.cardId), ASTRO_ZH_CLARIFIER));

  it("never repeats a summary", () => {
    const all = zhMeanings.flatMap((m) => [m.upright.summary, m.reversed.summary]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("looks meanings up by language", () => {
    expect(meaningIn("the-star", "en")).toBe(getMeaning("the-star"));
    expect(meaningIn("the-star", "zh").upright.summary).toBe("艰难之后的希望与复苏");
    expect(() => meaningIn("nope", "zh")).toThrow();
  });
});

describe("pairText() in Chinese", () => {
  it("names the clarifier in Chinese and adds reversed notes only when reversed", () => {
    const sun = meaningIn("the-sun", "zh");
    const cups = meaningIn("ten-of-cups", "zh");
    const up = pairText({ meaning: sun, name: cardName("the-sun", "zh"), reversed: false }, { meaning: cups, name: cardName("ten-of-cups", "zh"), reversed: false }, "past", "zh");
    expect(up.theme).toBe(sun.positions.past);
    expect(up.clarifier).toBe("圣杯十带来和谐，所以这个主题也许围绕家庭、爱的关系或情感上的圆满展开。");
    const rev = pairText({ meaning: sun, name: "太阳", reversed: true }, { meaning: cups, name: "圣杯十", reversed: true }, "future", "zh");
    expect(rev.theme).toBe(`${sun.positions.future}逆位时，也可能意味着被云遮住的喜悦，或被拉得太远的乐观。`);
    expect(rev.clarifier).toMatch(/^圣杯十带来.+。逆位时，也可能意味着.+。$/);
  });

  it("has no English for any pair", () => {
    const majors = zhMeanings.filter((m) => m.asTheme !== undefined);
    const minors = zhMeanings.filter((m) => m.asClarifier !== undefined);
    for (const [i, mj] of majors.entries())
      for (const pos of ["past", "present", "future"] as const) {
        const mn = minors[(i * 5) % minors.length]!;
        const out = pairText({ meaning: mj, name: cardName(mj.cardId, "zh"), reversed: true }, { meaning: mn, name: cardName(mn.cardId, "zh"), reversed: true }, pos, "zh");
        expect(out.theme + out.clarifier).not.toMatch(/[A-Za-z]/);
      }
  });
});
