import { describe, expect, it } from "vitest";
import { catalogue } from "../src/index.ts";
import { zh } from "../src/zh/index.ts";

// Astro Marseille's screens (spec §8.2–8.4, boards F1 and B1–B4): the wording, English and 中文, word for word.
const WORDING: Record<string, [string, string]> = {
  "app.deck.am.name": ["Astro Marseille", "Astro Marseille"],
  "app.deck.am.account_title": ["Your deck", "你的牌组"],
  "app.deck.am.account_note": ["Used for your daily card, Three pairs, seasonal spreads and AI readings, from your next draw.", "用于每日一牌、三组配对、节令牌阵和 AI 解读，从下一次抽牌开始。"],
  "app.deck.am.astro_detail": ["78 cards · Astro's own art", "78 张 · Astro 原创画面"],
  "app.deck.am.marseille_detail": ["80 cards · Marseille order · line art", "80 张 · 马赛顺序 · 线描画面"],
  "app.deck.am.saved": ["Saved. From your next draw: {deck}.", "已保存。下一次抽牌将使用{deck}。"],
  "app.deck.am.change": ["Change deck", "更换牌组"],
  "app.deck.am.today_one_sub": ["One card from the full deck of 80", "从完整的 80 张牌中抽一张"],
  "app.deck.am.fan_one": ["Shuffled deck, 80 cards face down", "洗好的牌，80 张背面朝上"],
  "app.deck.am.trumps_label": ["Trumps · 24 cards", "大牌 · 24 张"],
  "app.deck.am.season_note": ["One deck of 80, shuffled before you chose. You can check it after the reading.", "一副 80 张的牌，在你选牌前已洗好。读完后可以核对。"],
  "app.deck.am.verify": ["{deck} · {count} cards", "{deck} · {count} 张"]
};

describe("Astro Marseille wording", () => {
  it.each(Object.entries(WORDING))("%s reads as agreed in English and Chinese", (key, [en, zhText]) => {
    const e = catalogue[key as keyof typeof catalogue];
    expect(e?.default).toBe(en);
    expect(e?.group).toBe("Astro Marseille");
    expect(zh[key]).toBe(zhText);
  });
});
