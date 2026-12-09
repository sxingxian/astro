import { describe, expect, it } from "vitest";
import { catalogue, placeholdersIn } from "../src/index.ts";
import { parseDoc } from "../src/doc.ts";
import { validateOverride } from "../src/validate.ts";

/** The business details legal pages may use (packages/server/src/legal-tokens.ts). */
const TOKENS = ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email", "support_email", "effective_date"];

const entries = Object.values(catalogue);

describe("catalogue", () => {
  it("has unique, well-formed keys that match their surface", () => {
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
    for (const [k, e] of Object.entries(catalogue)) {
      expect(e.key, k).toBe(k);
      expect(k).toMatch(/^(landing|app|email|legal)\.[a-z0-9_.]+$/);
      expect(k.startsWith(`${e.surface}.`), k).toBe(true);
    }
  });
  it("has defaults that pass their own rules", () => {
    for (const e of entries) expect(validateOverride(e, e.default), e.key).toEqual({ ok: true });
  });
  it("lists every placeholder its default uses", () => {
    // Documents (legal pages) use {business_name}-style details instead, filled from the portal's Business details.
    for (const e of entries) expect([...e.placeholders].sort(), e.key).toEqual(e.format === "doc" ? [] : placeholdersIn(e.default));
  });
  it("covers the landing page", () => {
    expect(catalogue["landing.hero.title"].default).toBe("A card for today.\nA chart for your life.");
    expect(catalogue["landing.final.title"].default).toBe("Tonight's card is waiting.");
  });
});

describe("legal defaults", () => {
  it("are valid documents that use only the portal's business details", () => {
    for (const key of ["legal.terms", "legal.privacy", "legal.guidelines"] as const) {
      const value = catalogue[key].default;
      expect(parseDoc(value).ok, key).toBe(true);
      expect(placeholdersIn(value).filter((w) => !TOKENS.includes(w)), key).toEqual([]);
    }
  });
});
