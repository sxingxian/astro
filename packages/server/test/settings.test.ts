import { describe, expect, it } from "vitest";
import { parseSetting, SETTINGS } from "../src/settings";

describe("settings registry", () => {
  it("rejects values outside each setting's limits", () => {
    expect(parseSetting("reversal_rate", 1.5).success).toBe(false);
    expect(parseSetting("reversal_rate", 0.25).success).toBe(true);
    expect(parseSetting("guest_daily_cap", 0).success).toBe(false);
    expect(parseSetting("guest_daily_cap", 21).success).toBe(false);
    expect(parseSetting("guest_daily_cap", 2.5).success).toBe(false);
  });

  it("accepts only https social links, at most 6", () => {
    expect(parseSetting("social_links", ["http://instagram.com/astro"]).success).toBe(false);
    expect(parseSetting("social_links", ["javascript:alert(1)"]).success).toBe(false);
    expect(parseSetting("social_links", ["https://instagram.com/astro"]).success).toBe(true);
    expect(parseSetting("social_links", Array(7).fill("https://example.com")).success).toBe(false);
  });

  it("has a valid default for every setting, and an action that guards it", () => {
    for (const [key, def] of Object.entries(SETTINGS)) {
      expect(parseSetting(key as keyof typeof SETTINGS, def.default).success, key).toBe(true);
      expect(def.action, key).toMatch(/^((settings|ai|pricing|business)\.edit|reviews\.comments)$/);
    }
    expect(SETTINGS.ai_daily_cap_usd.action).toBe("ai.edit");
    expect(SETTINGS.maintenance_mode.action).toBe("settings.edit");
  });

  it("allows an empty contact email but not a malformed one", () => {
    expect(parseSetting("contact_email", "").success).toBe(true);
    expect(parseSetting("contact_email", "not-an-email").success).toBe(false);
  });
  it("keeps paid readings off sale until the owner turns them on in Pricing", () => {
    expect(SETTINGS.ai_reading_on_sale).toMatchObject({ default: false, action: "pricing.edit" });
    expect(SETTINGS.reader_reading_on_sale).toMatchObject({ default: false, action: "pricing.edit" });
    expect(parseSetting("ai_reading_on_sale", "yes").success).toBe(false);
  });
});

describe("reader readings settings", () => {
  it("keeps reader timing and share owner-only, with their defaults", () => {
    const want = { reader_accept_hours: 12, reader_hold_hours: 24, reader_deadline_hours: 48, follow_up_days: 7, reader_share_percent: 60, reader_per_person_per_day: 5 };
    for (const [k, v] of Object.entries(want)) {
      const s = SETTINGS[k as keyof typeof SETTINGS];
      expect(s.default, k).toBe(v);
      expect(s.action, k).toBe("pricing.edit");
    }
    expect(parseSetting("reader_hold_hours", 0).success).toBe(false);
    expect(parseSetting("reader_hold_hours", 73).success).toBe(false);
    expect(parseSetting("reader_deadline_hours", 11).success).toBe(false);
    expect(parseSetting("reader_deadline_hours", 168).success).toBe(true);
    expect(parseSetting("reader_share_percent", 101).success).toBe(false);
    expect(parseSetting("follow_up_days", 31).success).toBe(false);
  });

  it("keeps business details owner-only", () => {
    for (const k of ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email"] as const) {
      expect(SETTINGS[k].action, k).toBe("business.edit");
      expect(SETTINGS[k].default, k).toBe("");
    }
    expect(parseSetting("dpo_email", "not an email").success).toBe(false);
    expect(parseSetting("dpo_email", "").success).toBe(true);
    expect(parseSetting("business_uen", "x".repeat(21)).success).toBe(false);
    expect(parseSetting("business_address", "x".repeat(201)).success).toBe(false);
  });
});
