import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardScreen, saveDraft } from "@/lib/text";

// Card library → Astro Oracle (guidance card, spec 2026-12-09 §9): its own fields under "oracle." keys, owner only.
const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const owner = { id: "go1", role: "owner" as const };
const admin = { id: "ga1", role: "admin" as const };

beforeAll(async () => {
  await resetAndMigrate(url);
  for (const [id, role] of [["go1", "owner"], ["ga1", "admin"]] as const) {
    await db.$client`insert into "user" (id, name, email, email_verified, two_factor_enabled) values (${id}, ${id}, ${`${id}@example.com`}, true, true)`;
    await db.$client`insert into staff_role (user_id, role) values (${id}, ${role})`;
  }
});
afterAll(async () => {
  await db.$client.end();
});

describe("Astro Oracle meanings in the Card library", () => {
  it("lists the 52 cards by set and shows one card's six fields", async () => {
    const s = await cardScreen(db, "oracle-patience", "en", "astro_oracle");
    expect(s.cards).toHaveLength(52);
    expect(s.cards.filter((c) => c.group === "moons")).toHaveLength(13);
    expect(s.card).toMatchObject({ id: "oracle-patience", name: "Patience", numeral: "18" });
    expect(s.fields.map((f) => f.key)).toEqual(["oracle.oracle-patience.keywords", "oracle.oracle-patience.message", "oracle.oracle-patience.as_theme", "oracle.oracle-patience.as_advice", "oracle.oracle-patience.affirmation", "oracle.oracle-patience.reflect"]);
    const zh = await cardScreen(db, "oracle-patience", "zh", "astro_oracle");
    expect(zh.card.name).toBe("耐心");
    expect(zh.fields[1]!.english).toContain("Some things can't be hurried");
  });

  it("saves drafts for the owner only, with three keywords, and names them in Pending", async () => {
    await expect(saveDraft(db, admin, "oracle.oracle-patience.message", "Wait well.")).rejects.toThrow(/forbidden/);
    await expect(saveDraft(db, owner, "oracle.oracle-patience.keywords", "only, two")).rejects.toThrow(/three_keywords/);
    await expect(saveDraft(db, owner, "oracle.the-star.message", "x")).rejects.toThrow(/unknown_key/);
    await expect(saveDraft(db, owner, "oracle.oracle-patience.upright.summary", "x")).rejects.toThrow(/unknown_key/);
    expect(await saveDraft(db, owner, "oracle.oracle-patience.keywords", "waiting, timing, trust")).toEqual({ kind: "meanings" });
    const s = await cardScreen(db, "oracle-patience", "en", "astro_oracle");
    expect(s.pending).toEqual([{ key: "oracle.oracle-patience.keywords", title: "Astro Oracle · Patience · Keywords (three, comma separated)" }]);
    expect(s.cards.find((c) => c.id === "oracle-patience")!.draft).toBe(true);
    // The Astro deck's screen names the oracle draft too: one publish carries every deck.
    expect((await cardScreen(db, "the-star", "en", "astro")).pending[0]!.title).toMatch(/^Astro Oracle · Patience/);
  });
});
