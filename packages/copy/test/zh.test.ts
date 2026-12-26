import { describe, expect, it } from "vitest";
import { catalogue, defaultFor, placeholdersIn } from "../src/index.ts";
import { hasWebAddress, validateOverride } from "../src/validate.ts";
import { zh } from "../src/zh/index.ts";

// Plan 5 Part 4a: every app, landing and email key has Chinese that obeys the same rules as an override.

const entries = Object.values(catalogue).filter((e) => e.surface !== "legal");
// English words allowed on a Chinese screen: names, abbreviations and things people type.
const ALLOWED = new Set(["Astro", "Superior", "Niko", "Midnight", "Poetry", "Studio", "Stripe", "CSV", "PNG", "PDF", "JSON", "SOS", "DELETE", "TA", "QQ", "AI", "Medieval", "Feathers", "Marseille", "Telegram", "GeoNames", "CC", "BY"]);

describe("Chinese wording", () => {
  it("has every non-legal key and nothing else", () => {
    const missing = entries.filter((e) => !zh[e.key]).map((e) => e.key);
    expect(missing).toEqual([]);
    const extra = Object.keys(zh).filter((k) => !catalogue[k as keyof typeof catalogue] || catalogue[k as keyof typeof catalogue].surface === "legal");
    expect(extra).toEqual([]);
  });

  it("keeps each key's placeholders, limit and line-break rule", () => {
    for (const e of entries) {
      const text = zh[e.key]!;
      expect(placeholdersIn(text), e.key).toEqual(placeholdersIn(e.default));
      expect(validateOverride(e, text), `${e.key}: ${text}`).toEqual({ ok: true });
    }
  });

  it("has no stray English words", () => {
    // Lines that use the other language on purpose (and the Marseille cards La Foundre and Le Consultant): the seasons' English names, the link to the English page, and the
    // Medieval Feathers titles, kept in French as printed on the cards.
    const otherLanguage = /^(landing\.(hero\.glance_4|tarot\.tick_2|page_tarot\.a3|ways\.ziwei_label|ziwei\.label|seasons\.[a-z]+_alt|seasons\.language_link)|app\.deck\.mf\.[a-z_]+)$/;
    for (const e of entries) {
      if (otherLanguage.test(e.key)) continue;
      const words = zh[e.key]!.replace(/\{[a-z_0-9]+\}/g, "").match(/[A-Za-z]{2,}/g) ?? [];
      const stray = words.filter((w) => !ALLOWED.has(w) && !/^[IVX]+$/.test(w));
      expect(stray, `${e.key}: ${zh[e.key]}`).toEqual([]);
    }
  });

  it("is chosen only for Chinese and never for legal pages", () => {
    const e = catalogue["app.today.title"];
    expect(defaultFor(e, "en", zh)).toBe(e.default);
    expect(defaultFor(e, "zh", zh)).toBe(zh["app.today.title"]);
    expect(defaultFor(e, "zh")).toBe(e.default); // no Chinese module passed: English, never a blank
    const legal = Object.values(catalogue).find((x) => x.surface === "legal")!;
    expect(defaultFor(legal, "zh", zh)).toBe(legal.default);
  });
});

describe("web addresses in Chinese", () => {
  it("reads a Chinese full stop between sentences as a full stop", () => {
    expect(hasWebAddress("欢迎来到 Astro。请确认你的邮箱地址。")).toBe(false);
  });
  it("still finds addresses written with Chinese or full-width dots", () => {
    expect(hasWebAddress("请访问 evil。com。谢谢")).toBe(true);
    expect(hasWebAddress("例子.中国")).toBe(true);
    expect(hasWebAddress("www.example.com")).toBe(true);
  });
});
