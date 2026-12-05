import { catalogue, defaultFor, type AppKey } from "@astro/copy";
import { describe, expect, it } from "vitest";
import { marseilleArt } from "@astro/ui/marseille";
import { deckCardName, deckFace, searchCards } from "@/lib/deck";

// Reads the default wording, with one portal override, as the pages' `t` would.
const overrides: Partial<Record<AppKey, string>> = { "app.deck.mf.justice": "La Iustice" };
const t = (key: AppKey) => overrides[key] ?? defaultFor(catalogue[key], "en");
const ids = (deck: "astro" | "medieval_feathers", q: string, only: "major" | "minor" | null = null) => searchCards(t, deck, q, only).map((c) => c.id);

describe("Medieval Feathers cards on screen", () => {
  it("shows the published title and the printed number; nothing for Astro's deck", () => {
    expect(deckFace(t, "medieval_feathers", "justice")).toEqual({ numeral: "VIII", title: "La Iustice" });
    expect(deckFace(t, "medieval_feathers", "death")).toEqual({ numeral: "XIII", title: null });
    expect(deckFace(t, "astro", "justice")).toBeUndefined();
    expect(deckCardName(t, "en", "medieval_feathers", "two-of-swords")).toBe("Deux d'Épées · Two of Swords");
    expect(deckCardName(t, "en", "astro", "two-of-swords")).toBe("Two of Swords");
    expect(deckCardName(t, "en", "medieval_feathers", "la-foundre")).toBe("La Foundre");
  });

  it("gives Astro Marseille cards their numeral, title and loaded line art", () => {
    expect(deckFace(t, "astro_marseille", "justice", marseilleArt)).toEqual({ numeral: "VIII", title: "La Iustice", art: marseilleArt["justice"] });
    expect(deckFace(t, "astro_marseille", "death", marseilleArt)).toEqual({ numeral: "XIII", title: null, art: marseilleArt["death"] });
    expect(deckFace(t, "astro_marseille", "la-foundre", marseilleArt)?.art).toContain("<");
    // Before the art's chunk has loaded: the numeral and title, no art yet.
    expect(deckFace(t, "astro_marseille", "justice")).toEqual({ numeral: "VIII", title: "La Iustice" });
    // Only Astro Marseille gets the art; Astro's deck has no face of its own.
    expect(deckFace(t, "medieval_feathers", "justice", marseilleArt)).toEqual({ numeral: "VIII", title: "La Iustice" });
    expect(deckFace(t, "astro", "justice", marseilleArt)).toBeUndefined();
    expect(deckCardName(t, "en", "astro_marseille", "two-of-swords")).toBe("Deux d'Épées · Two of Swords");
  });

  it("finds cards by title without accents, by printed number, and by Astro's name", () => {
    expect(ids("medieval_feathers", "epees roi")).toEqual(["king-of-swords"]);
    expect(ids("medieval_feathers", "foundre")).toEqual(["la-foundre"]);
    expect(ids("medieval_feathers", "8", "major")).toEqual(["justice"]);
    expect(ids("medieval_feathers", "maison dieu")).toEqual(["the-tower"]);
    expect(ids("medieval_feathers", "consultant", "minor")).toEqual([]);
    expect(ids("astro", "consultant")).toEqual([]);
    expect(ids("astro", "ten cups")).toEqual(["ten-of-cups"]);
    expect(ids("astro", "圣杯十")).toEqual(["ten-of-cups"]);
    expect(ids("medieval_feathers", "deux epees")).toEqual(["two-of-swords"]);
  });
});
