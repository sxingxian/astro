import { describe, expect, it } from "vitest";
import { noContact } from "../src/contact";

describe("noContact", () => {
  it("refuses contact details in free text", () => {
    for (const bad of ["mail me at a@b.co", "call 9123 4567", "+65 6123 4567", "see www.example.com", "https://x.io", "find me on example.com", "HTTP://X.IO"]) expect(noContact(bad), bad).toBe(false);
    for (const ok of ["The Three of Cups asks you to celebrate.", "Trust the 7 days ahead", "Version 2.0 of you", "Rest. Then begin.", "e.g. a small step"]) expect(noContact(ok), ok).toBe(true);
  });
});

describe("noContact in Chinese (Plan 5 Part 4a)", () => {
  it("refuses Chinese ways of passing on contact details", () => {
    for (const bad of [
      "加我微信聊",
      "威信：abc123",
      "薇信 tarot88",
      "V信 tarot88",
      "我的 vx 是 luna",
      "wx: luna_tarot",
      "加我好友",
      "QQ 12345",
      "扣扣号码发你",
      "电话１３８１２３４５６７８", // full-width digits
      "邮箱 luna＠example．com", // full-width @ and dot
      "看这里 example。com",
      "一三八一二三四五六七八"
    ])
      expect(noContact(bad), bad).toBe(false);
  });

  it("lets ordinary Chinese comments through", () => {
    for (const ok of [
      "解读很温柔，也很准确。谢谢！",
      "欢迎参加我们的读书会，感觉收获很多。",
      "三张牌讲得很清楚，第一张最有共鸣。",
      "星星这张牌让我想到了很多事情。",
      "增加我对自己的信心，非常感谢。",
      "2026年12月1日的解读，五星推荐。"
    ])
      expect(noContact(ok), ok).toBe(true);
  });
});
