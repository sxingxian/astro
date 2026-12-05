import { describe, expect, it } from "vitest";
import { colors, contrastRatio } from "../src/index";

describe("contrastRatio", () => {
  it("returns 21 for white on black and 1 for identical colours", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 1);
    expect(contrastRatio("#8CB2FF", "#8CB2FF")).toBe(1);
  });
});

describe("text colour pairs meet WCAG AA (4.5:1)", () => {
  const pairs: Array<[string, string, string]> = [
    ["moon on night", colors.moon, colors.night],
    ["moon on ink", colors.moon, colors.ink],
    ["haze on ink", colors.haze, colors.ink],
    ["muted on night", colors.muted, colors.night],
    ["muted on ink", colors.muted, colors.ink],
    ["accent on night", colors.accent, colors.night],
    ["accent on ink", colors.accent, colors.ink],
    ["night on accent (button text)", colors.night, colors.accent],
    ["gold on night", colors.gold, colors.night],
    ["gold on ink", colors.gold, colors.ink],
    ["goldDeep on moon (card face numbers)", colors.goldDeep, colors.moon],
    ["inkDay on paper", colors.inkDay, colors.paper],
    ["goldDeep on paper", colors.goldDeep, colors.paper]
  ];
  it.each(pairs)("%s", (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
