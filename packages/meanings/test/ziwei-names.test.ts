import {
  BOSHI_ZH, BRANCHES, BRIGHTNESS_ZH, BUREAU_ZH, CHANGSHENG_ZH, JIANGQIAN_ZH, MAIN_STARS, MINOR_STARS, MOVING_ZH, MUTAGENS, PALACES, PATTERNS, STAR_ZH, STEMS,
  SUIQIAN_ZH, TEN_GOD_ZH, type Star
} from "@astro/ziwei";
import { describe, expect, it } from "vitest";
import { MINOR_EN, ziweiLibrary, zwNames } from "../src/ziwei";

// Owner, 23 Dec 2026: with EN selected, no Chinese wording anywhere in the Zi Wei screens.
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const en = ziweiLibrary("en");
const N = zwNames(en, "en");
const Z = zwNames(ziweiLibrary("zh"), "zh");

/** Every string inside a value, however nested. */
const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);

describe("Zi Wei names in English", () => {
  it("gives an English name for every star, palace, branch, stem, spirit, 十神, pattern and mark, with no Chinese", () => {
    const all = [
      ...BRANCHES.map(N.branch), ...STEMS.map(N.stem), ...STEMS.map(N.stemShort), ...STEMS.flatMap((s) => BRANCHES.map((b) => N.stemBranch(s, b))),
      ...PALACES.map(N.palace), ...(Object.keys(STAR_ZH) as Star[]).flatMap((s) => [N.star(s), N.starFull(s)]), ...MINOR_STARS.flatMap((m) => [N.star(m), N.starFull(m)]),
      ...(Object.keys(BRIGHTNESS_ZH) as (keyof typeof BRIGHTNESS_ZH)[]).map(N.brightness), ...MUTAGENS.flatMap((m) => [N.mutagen(m), N.mutagenMark(m)]),
      ...(Object.keys(BUREAU_ZH) as (keyof typeof BUREAU_ZH)[]).map(N.bureau),
      ...(Object.keys(CHANGSHENG_ZH) as (keyof typeof CHANGSHENG_ZH)[]).map(N.changsheng), ...(Object.keys(BOSHI_ZH) as (keyof typeof BOSHI_ZH)[]).map(N.boshi),
      ...(Object.keys(JIANGQIAN_ZH) as (keyof typeof JIANGQIAN_ZH)[]).map(N.jiangqian), ...(Object.keys(SUIQIAN_ZH) as (keyof typeof SUIQIAN_ZH)[]).map(N.suiqian),
      ...(Object.keys(TEN_GOD_ZH) as (keyof typeof TEN_GOD_ZH)[]).map(N.tenGod), ...(Object.keys(MOVING_ZH) as (keyof typeof MOVING_ZH)[]).map(N.moving),
      ...PATTERNS.map(N.pattern), ...strings(N.tags)
    ];
    for (const s of all) {
      expect(s, s).not.toMatch(CJK);
      expect(s.trim().length, s).toBeGreaterThan(0);
    }
    // Short enough for the chart cells.
    for (const m of MINOR_STARS) expect(MINOR_EN[m][0].length, m).toBeLessThanOrEqual(13);
    for (const k of Object.keys(CHANGSHENG_ZH) as (keyof typeof CHANGSHENG_ZH)[]) expect(N.changsheng(k).length, k).toBeLessThanOrEqual(12);
  });

  it("shows English with pinyin in the sheet, and 中文 unchanged", () => {
    expect(N.starFull("zi_wei")).toBe("Emperor (Zi Wei)");
    expect(N.starFull("tian_xi")).toBe("Joy (Tian Xi)");
    expect(N.stemBranch("geng", "wu")).toBe("Metal Horse");
    expect(N.stem("geng")).toBe("Yang Metal");
    expect(N.branch("wu")).toBe("Horse");
    expect(N.changsheng("tai")).toBe("Seed");
    expect(N.tenGod("bi_jian")).toBe("Peer");
    expect([Z.star("zi_wei"), Z.stemBranch("geng", "wu"), Z.star("tian_xi"), Z.mutagenMark("lu")]).toEqual(["紫微", "庚午", "天喜", "禄"]);
    expect(MAIN_STARS.map(N.star)).not.toContain(undefined);
  });

  it("keeps Chinese out of every English library text", () => {
    for (const s of strings(en)) expect(s, s.slice(0, 80)).not.toMatch(CJK);
  });
});
