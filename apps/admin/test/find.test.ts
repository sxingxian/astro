import { describe, expect, it } from "vitest";
import { firstMatch } from "@/components/text/match";

// "Find a line" (owner, 1 Dec): a pasted Chinese phrase, English words or a key, folded the same way.
describe("firstMatch", () => {
  const line = { zh: "解读完成后我们会发邮件给你。", en: "We'll email you when your reading is ready.", key: "app.today.paid_ready" };
  const find = (q: string) => firstMatch([line.zh, line.en, line.key], q);

  it("finds a Chinese phrase, English words and a key", () => {
    expect(find("发邮件")).toEqual({ text: line.zh, start: 8, end: 11 });
    expect(find("EMAIL YOU")?.text).toBe(line.en);
    expect(find("paid_ready")?.text).toBe(line.key);
    expect(find("nothing like this")).toBeNull();
  });

  it("folds full-width letters and digits, and maps the match back onto the original", () => {
    const text = "第３张牌…Ａstro";
    expect(firstMatch([text], "3张")).toEqual({ text, start: 1, end: 3 });
    // "…" folds to three dots: the mark still covers exactly the original characters.
    expect(firstMatch([text], "...astro")).toEqual({ text, start: 4, end: text.length });
  });
});
