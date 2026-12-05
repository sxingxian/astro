import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { getSetting, setSetting } from "@astro/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardScreen, createPreview, entryFor, publish, saveDraft, useDefault, type PublishDeps } from "@/lib/text";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const owner = { id: "o1", role: "owner" as const };
const admin = { id: "a1", role: "admin" as const };
const moderator = { id: "m1", role: "moderator" as const };
const deps = (): PublishDeps => ({ fetch: async () => new Response("{}"), hookUrl: undefined, now: new Date("2026-12-05T03:00:00Z"), log: async () => undefined });

async function person(id: string, role: string) {
  await db.$client`insert into "user" (id, name, email, email_verified, two_factor_enabled) values (${id}, ${id}, ${`${id}@example.com`}, true, true)`;
  await db.$client`insert into staff_role (user_id, role) values (${id}, ${role})`;
}

beforeAll(async () => {
  await resetAndMigrate(url);
  await person("o1", "owner");
  await person("a1", "admin");
  await person("m1", "moderator");
});
afterAll(async () => {
  await db.$client.end();
});

describe("the Astro Marseille switch", () => {
  it("is off by default and saved only by roles with settings.edit", async () => {
    expect(await getSetting(db, "astro_marseille")).toBe(false);
    await expect(setSetting(db, moderator, "astro_marseille", true)).rejects.toMatchObject({ status: 403 });
    expect(await getSetting(db, "astro_marseille")).toBe(false);
    expect(await setSetting(db, admin, "astro_marseille", true)).toEqual({ from: false, to: true });
    expect(await getSetting(db, "astro_marseille")).toBe(true);
    await expect(setSetting(db, admin, "astro_marseille", "yes")).rejects.toMatchObject({ status: 400 });
  });
});

describe("Astro Marseille meanings", () => {
  it("resolves marseille.<card>.<field> against the Marseille text, and leaves Astro keys alone", () => {
    const found = entryFor("marseille.justice.upright.summary");
    expect(found?.kind).toBe("meanings");
    expect(found?.entry.default).toBe(marseilleDefault("justice"));
    expect(entryFor("justice.upright.summary")?.entry.default).not.toBe(found?.entry.default);
    expect(entryFor("marseille.la-foundre.upright.summary")?.kind).toBe("meanings");
    expect(entryFor("marseille.nope.upright.summary")).toBeNull();
    expect(entryFor("marseille.justice.nope")).toBeNull();
    expect(entryFor("marseille.the-star.as_clarifier")).toBeNull(); // a Major has no clarifier
    expect(entryFor("the-star.upright.summary")?.entry.group).toBe("the-star");
  });

  it("saves a draft, previews it and publishes it, under the marseille. key", async () => {
    await expect(saveDraft(db, owner, "marseille.nope.upright.summary", "x")).rejects.toThrow(/unknown_key/);
    await expect(saveDraft(db, admin, "marseille.justice.upright.summary", "x")).rejects.toThrow(/forbidden/);
    await expect(saveDraft(db, owner, "marseille.justice.upright.summary", "x".repeat(5000))).rejects.toThrow(/too_long/);
    expect(await saveDraft(db, owner, "marseille.justice.upright.summary", "Weigh it fairly.")).toEqual({ kind: "meanings" });
    const screen = await cardScreen(db, "justice", "en", "astro_marseille");
    expect(screen.fields.find((f) => f.key === "marseille.justice.upright.summary")?.draft).toBe("Weigh it fairly.");
    expect(screen.pending).toEqual([{ key: "marseille.justice.upright.summary", title: "Astro Marseille · La Justice · Upright: summary" }]);
    expect(screen.cards.find((c) => c.id === "justice")?.draft).toBe(true);
    // Astro's own Justice is untouched.
    const astro = await cardScreen(db, "justice", "en");
    expect(astro.fields.find((f) => f.key === "justice.upright.summary")?.draft).toBeNull();
    expect(astro.cards.find((c) => c.id === "justice")?.draft).toBe(false);
    expect(astro.pending).toEqual(screen.pending); // one publish carries both decks

    const preview = await createPreview(db, owner, "meanings", new Date("2026-12-05T03:00:00Z"), async () => undefined);
    const [p] = await db.$client<{ snapshot: Record<string, string> }[]>`select snapshot from text_preview where id = ${preview.id}`;
    expect(p?.snapshot).toEqual({ "marseille.justice.upright.summary": "Weigh it fairly." });

    const v = await publish(db, owner, "meanings", "", deps());
    const [row] = await db.$client<{ snapshot: Record<string, string> }[]>`select snapshot from text_version where id = ${v.version}`;
    expect(row?.snapshot).toEqual({ "marseille.justice.upright.summary": "Weigh it fairly." });
    const after = await cardScreen(db, "justice", "en", "astro_marseille");
    expect(after.fields.find((f) => f.key === "marseille.justice.upright.summary")?.live).toBe("Weigh it fairly.");
    expect(after.pending).toEqual([]);

    await useDefault(db, owner, "marseille.justice.upright.summary");
    expect((await cardScreen(db, "justice", "en", "astro_marseille")).pending).toHaveLength(1); // going back to default is pending
  });

  it("lists 80 cards with their numerals and French titles, the extras among the Majors", async () => {
    const screen = await cardScreen(db, "la-foundre", "en", "astro_marseille");
    expect(screen.cards).toHaveLength(80);
    const majors = screen.cards.filter((c) => c.group === "majors");
    expect(majors).toHaveLength(24);
    expect(majors.map((c) => c.id)).toEqual(expect.arrayContaining(["la-foundre", "le-consultant"]));
    expect(screen.cards.find((c) => c.id === "justice")).toMatchObject({ numeral: "VIII", name: "La Justice" });
    expect(screen.cards.find((c) => c.id === "strength")).toMatchObject({ numeral: "XI" });
    expect(screen.cards.find((c) => c.id === "death")).toMatchObject({ numeral: "XIII", name: "Death" }); // untitled: the Astro name stands in
    expect(screen.cards.find((c) => c.id === "three-of-cups")).toMatchObject({ numeral: "III", name: "Trois de Coupes" });
    expect(screen.card).toMatchObject({ id: "la-foundre", numeral: "" });
    expect(screen.fields.map((f) => f.key)).toContain("marseille.la-foundre.upright.summary");
    // Chinese: the Marseille Chinese text, with the English beside it.
    const zh = await cardScreen(db, "justice", "zh", "astro_marseille");
    const f = zh.fields.find((x) => x.key === "marseille.justice.upright.summary")!;
    expect(f.default).not.toBe(f.english);
    expect(f.english).toBe(marseilleDefault("justice"));
  });

  it("lists Astro's own 78 cards, without the extras", async () => {
    const astro = await cardScreen(db, "the-fool", "en");
    expect(astro.cards).toHaveLength(78);
    expect(astro.cards.map((c) => c.id)).not.toEqual(expect.arrayContaining(["la-foundre"]));
    expect(astro.cards.map((c) => c.id)).not.toEqual(expect.arrayContaining(["le-consultant"]));
    expect(astro.cards.find((c) => c.id === "justice")).toMatchObject({ numeral: "XI", name: "Justice" });
    // Asking for an extra on the Astro list opens the first card instead.
    expect((await cardScreen(db, "la-foundre", "en")).card.id).toBe("the-fool");
  });

  it("still names an old unprefixed draft of an extra in the pending list", async () => {
    await saveDraft(db, owner, "la-foundre.upright.summary", "An old Part A edit.");
    const astro = await cardScreen(db, "the-fool", "en");
    expect(astro.pending.map((p) => p.title)).toContain("La Foundre · Upright: summary");
    await useDefault(db, owner, "la-foundre.upright.summary");
  });
});

import { marseilleMeaning } from "@astro/meanings/marseille";
function marseilleDefault(id: string): string {
  return marseilleMeaning(id).upright.summary;
}
