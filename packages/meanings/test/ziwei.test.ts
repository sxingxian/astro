import { AUX_STARS, BRIGHTNESS, BUREAUS, MAIN_STARS, MUTAGENS, PALACES } from "@astro/ziwei";
import { describe, expect, it } from "vitest";
import { mainStarText, palaceText, starInPalaceText, ZIWEI_FIELDS, ziweiLibrary, ziweiWith } from "../src/ziwei";

// The house rules (STYLE.md) for the Zi Wei library, in both languages.
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const chars = (s: string) => [...s.replace(/\s/g, "")].length;
const banned = /\b(will (die|happen|definitely)|guarantee|diagnos|cure|lawsuit|invest(ment)? advice|bad luck year|doomed|fated to)\b/i;
const zhBanned = /必定|一定会|保证|诊断|治愈|治好|投资建议|官司|注定|大凶|血光|死亡|寿命/;

const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei library coverage", () => {
  for (const [lang, lib] of [["en", en], ["zh", zh]] as const) {
    it(`${lang}: has every palace, star and transformation once, in key order`, () => {
      expect(lib.palaces.map((p) => p.palace)).toEqual([...PALACES]);
      expect(lib.mainStars.map((s) => s.star)).toEqual([...MAIN_STARS]);
      expect(lib.auxStars.map((s) => s.star)).toEqual([...AUX_STARS]);
      expect(lib.mutagens.map((m) => m.mutagen)).toEqual([...MUTAGENS]);
      expect(Object.keys(lib.labels.brightness).sort()).toEqual([...BRIGHTNESS].sort());
      expect(Object.keys(lib.labels.bureau).sort()).toEqual([...BUREAUS].sort());
    });

    it(`${lang}: has unique names`, () => {
      for (const list of [lib.palaces.map((p) => p.name), lib.mainStars.map((s) => s.name), lib.auxStars.map((s) => s.name), lib.mutagens.map((m) => m.name)]) {
        expect(new Set(list).size).toBe(list.length);
      }
    });

    it(`${lang}: matches the English set's star kinds`, () => {
      expect(lib.auxStars.map((s) => s.kind)).toEqual(en.auxStars.map((s) => s.kind));
    });
  }
});

describe("Zi Wei library, English lengths and tone", () => {
  it("palaces: one line of 2–8 words, about 40–80 words", () => {
    for (const p of en.palaces) {
      expect(words(p.short), p.palace).toBeGreaterThanOrEqual(2);
      expect(words(p.short), p.palace).toBeLessThanOrEqual(8);
      expect(words(p.about), p.palace).toBeGreaterThanOrEqual(40);
      expect(words(p.about), p.palace).toBeLessThanOrEqual(80);
    }
  });

  it("main stars: three keywords, portrait 60–110 words, dim line 10–30 words", () => {
    for (const s of en.mainStars) {
      expect(s.keywords).toHaveLength(3);
      expect(words(s.portrait), s.star).toBeGreaterThanOrEqual(60);
      expect(words(s.portrait), s.star).toBeLessThanOrEqual(110);
      expect(words(s.dim), s.star).toBeGreaterThanOrEqual(10);
      expect(words(s.dim), s.star).toBeLessThanOrEqual(30);
    }
  });

  it("auxiliary stars 20–60 words, transformations 25–50 words", () => {
    for (const s of en.auxStars) {
      expect(words(s.about), s.star).toBeGreaterThanOrEqual(20);
      expect(words(s.about), s.star).toBeLessThanOrEqual(60);
    }
    for (const m of en.mutagens) {
      expect(words(m.about), m.mutagen).toBeGreaterThanOrEqual(25);
      expect(words(m.about), m.mutagen).toBeLessThanOrEqual(50);
    }
  });

  it("avoids fatalism, fear and professional advice", () => {
    const all = JSON.stringify(en);
    expect(all).not.toMatch(banned);
  });

  it("keeps the Health palace to rest and habits", () => {
    const h = palaceText(en, "health").about;
    expect(h).toMatch(/rest/);
    expect(h).toMatch(/doctor/);
  });
});

describe("Zi Wei library, Chinese", () => {
  it("has text everywhere English does, within sensible lengths", () => {
    zh.palaces.forEach((p) => {
      expect(chars(p.short), p.palace).toBeGreaterThanOrEqual(3);
      expect(chars(p.about), p.palace).toBeGreaterThanOrEqual(60);
      expect(chars(p.about), p.palace).toBeLessThanOrEqual(180);
    });
    zh.mainStars.forEach((s) => {
      expect(s.keywords).toHaveLength(3);
      expect(chars(s.portrait), s.star).toBeGreaterThanOrEqual(100);
      expect(chars(s.portrait), s.star).toBeLessThanOrEqual(220);
      expect(chars(s.dim), s.star).toBeGreaterThanOrEqual(15);
      expect(chars(s.dim), s.star).toBeLessThanOrEqual(60);
    });
    zh.auxStars.forEach((s) => expect(chars(s.about), s.star).toBeGreaterThanOrEqual(25));
    zh.mutagens.forEach((m) => expect(chars(m.about), m.mutagen).toBeGreaterThanOrEqual(35));
  });

  it("avoids fatalism, fear and professional advice", () => {
    expect(JSON.stringify(zh)).not.toMatch(zhBanned);
  });

  it("uses Chinese punctuation and no stray English words", () => {
    const text = JSON.stringify([zh.palaces.map((p) => [p.name, p.short, p.about]), zh.mainStars.map((s) => [s.name, s.keywords, s.portrait, s.dim]), zh.auxStars.map((s) => s.about), zh.mutagens.map((m) => m.about)]);
    expect(text.replaceAll("Astro", "")).not.toMatch(/[A-Za-z]{2,}/);
    expect(text).not.toMatch(/[「」]/);
  });
});

describe("Zi Wei overrides", () => {
  it("lists every editable field once", () => {
    const keys = ZIWEI_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("ziwei.palace.life.about");
    expect(keys).toContain("ziwei.star.zi_wei.portrait");
    expect(keys).toContain("ziwei.label.brightness_xian.text");
  });

  it("keeps every default within its field's limit", () => {
    for (const lib of [en, zh]) {
      const applied = ziweiWith(lib === en ? "en" : "zh", {});
      for (const p of applied.palaces) expect(p.about.length).toBeLessThanOrEqual(700);
      for (const s of applied.mainStars) expect(s.portrait.length).toBeLessThanOrEqual(900);
    }
  });

  it("applies published overrides and ignores bad keyword lines", () => {
    const lib = ziweiWith("en", {
      "ziwei.palace.life.about": "Edited.",
      "ziwei.star.zi_wei.keywords": "one, two, three",
      "ziwei.star.tian_ji.keywords": "only, two",
      "ziwei.label.brightness_xian.text": "Low"
    });
    expect(palaceText(lib, "life").about).toBe("Edited.");
    expect(mainStarText(lib, "zi_wei").keywords).toEqual(["one", "two", "three"]);
    expect(mainStarText(lib, "tian_ji").keywords).toEqual(en.mainStars[1]!.keywords);
    expect(lib.labels.brightness.xian).toBe("Low");
    expect(palaceText(ziweiWith("en", {}), "life").about).toBe(palaceText(en, "life").about);
  });
});

describe("Zi Wei star-in-palace meanings", () => {
  const starsWritten = [...new Set(en.inPalace.map((e) => e.star))];

  it("covers every main star in every palace (168), in both languages, in key order", () => {
    expect(starsWritten).toEqual([...MAIN_STARS]);
    expect(en.inPalace).toHaveLength(168);
    const expected = MAIN_STARS.filter((s) => starsWritten.includes(s)).flatMap((s) => PALACES.map((p) => `${s}/${p}`));
    expect(en.inPalace.map((e) => `${e.star}/${e.palace}`)).toEqual(expected);
    expect(zh.inPalace.map((e) => `${e.star}/${e.palace}`)).toEqual(expected);
  });

  it("English: 35–70 words, all different, no fatalism or professional advice", () => {
    for (const e of en.inPalace) {
      expect(words(e.text), `${e.star}/${e.palace}`).toBeGreaterThanOrEqual(35);
      expect(words(e.text), `${e.star}/${e.palace}`).toBeLessThanOrEqual(70);
      expect(e.text, `${e.star}/${e.palace}`).not.toMatch(banned);
    }
    expect(new Set(en.inPalace.map((e) => e.text)).size).toBe(en.inPalace.length);
  });

  it("Chinese: 60–150 characters, all different, no fatalism or professional advice", () => {
    for (const e of zh.inPalace) {
      expect(chars(e.text), `${e.star}/${e.palace}`).toBeGreaterThanOrEqual(60);
      expect(chars(e.text), `${e.star}/${e.palace}`).toBeLessThanOrEqual(150);
      expect(e.text, `${e.star}/${e.palace}`).not.toMatch(zhBanned);
      expect(e.text.replaceAll("Astro", "")).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(new Set(zh.inPalace.map((e) => e.text)).size).toBe(zh.inPalace.length);
  });

  it("reads the Health palace for rest and pace only", () => {
    for (const e of en.inPalace.filter((x) => x.palace === "health")) {
      expect(e.text).toMatch(/rest/i);
      expect(e.text).not.toMatch(/\b(ill|illness|disease|sick|symptom)/i);
    }
    for (const e of zh.inPalace.filter((x) => x.palace === "health")) {
      expect(e.text).toMatch(/休息/);
      expect(e.text).not.toMatch(/疾病|生病|病症|症状/);
    }
  });

  it("can be overridden like every other line", () => {
    const first = en.inPalace[0]!;
    const key = `ziwei.in.${first.star}_${first.palace}.text`;
    expect(ZIWEI_FIELDS.map((f) => f.key)).toContain(key);
    expect(starInPalaceText(ziweiWith("en", { [key]: "Edited." }), first.star, first.palace)?.text).toBe("Edited.");
    expect(starInPalaceText(en, "po_jun", "parents")?.text).toMatch(/independence/);
  });
});
