import { BOSHI, CHANGSHENG, JIANGQIAN, MINOR_STARS, SUIQIAN, TEN_GODS } from "@astro/ziwei";
import { describe, expect, it } from "vitest";
import { GLOSS_SETS, ziweiLibrary, ziweiWith, ZIWEI_FIELDS } from "../src/ziwei/index";

const KEYS = { minor: MINOR_STARS, changsheng: CHANGSHENG, boshi: BOSHI, jiangqian: JIANGQIAN, suiqian: SUIQIAN, tenGod: TEN_GODS } as const;
// The safety rules: no lifespan or death, no illness, no fixed fate.
const UNSAFE = /\b(death|die|dies|dying|lifespan|illness|disease|sick|fate|doomed)\b|寿命|死亡|疾病|生病|命中注定/i;

describe("detailed chart glosses", () => {
  for (const lang of ["en", "zh"] as const) {
    it(`${lang}: one short, safe gloss for every key`, () => {
      const g = ziweiLibrary(lang).glosses;
      for (const set of GLOSS_SETS) {
        expect(Object.keys(g[set]).sort(), set).toEqual([...KEYS[set]].sort());
        for (const [id, text] of Object.entries(g[set])) {
          expect(text.length, `${set} ${id}`).toBeGreaterThan(1);
          expect(text.length, `${set} ${id}`).toBeLessThanOrEqual(70);
          expect(text, `${set} ${id}`).not.toMatch(UNSAFE);
        }
      }
    });
  }

  it("can be edited in the portal", () => {
    expect(ZIWEI_FIELDS.filter((f) => f.key.startsWith("ziwei.gloss.")).length).toBe(38 + 48 + 10);
    expect(ziweiWith("en", { "ziwei.gloss.minor_tian_xi.text": "Good news" }).glosses.minor.tian_xi).toBe("Good news");
    expect(ziweiWith("en", {}).glosses.tenGod.bi_jian).toBe(ziweiLibrary("en").glosses.tenGod.bi_jian);
  });
});
