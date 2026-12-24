import { describe, expect, it } from "vitest";
import { nameWidth } from "../src/reading/CardOpening";

describe("nameWidth", () => {
  it("fits a short name on one line and a longer one by its longest word", () => {
    expect(nameWidth("The Star")).toBe(8);
    expect(nameWidth("The Hierophant")).toBe(10);
    expect(nameWidth("Knight of Pentacles")).toBe(9);
  });
  it("counts a Chinese character as nearly two letters wide", () => {
    expect(nameWidth("命运之轮")).toBeCloseTo(7.2);
  });
});
