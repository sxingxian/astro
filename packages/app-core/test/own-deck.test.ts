import { majors, minors } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { ownDecks, sealedOwnDecks } from "../src/draw/own-deck";

const M = majors.map((c) => c.id);
const m = minors.map((c) => c.id);
const pairs = [M[7]!, m[7]!, M[9]!, m[20]!, M[8]!, m[33]!].map((card, i) => ({ card, reversed: i === 4 }));

describe("own-deck cards", () => {
  it("splits three pairs into the Majors and the Minors, in position order", () => {
    expect(ownDecks("three", { positions: pairs })).toEqual([
      { stage: "majors", order: [M[7], M[9], M[8]], orientations: ["upright", "upright", "reversed"] },
      { stage: "minors", order: [m[7], m[20], m[33]], orientations: ["upright", "upright", "upright"] }
    ]);
  });

  it("refuses a Minor in a Major's place, a repeated card, an unknown card, or the wrong count", () => {
    const swap = pairs.map((p, i) => (i === 0 ? { ...p, card: m[1]! } : p));
    const twice = pairs.map((p, i) => (i === 2 ? { ...p, card: M[7]! } : p));
    const unknown = pairs.map((p, i) => (i === 1 ? { ...p, card: "not-a-card" } : p));
    for (const positions of [swap, twice, unknown, pairs.slice(0, 5)]) expect(ownDecks("three", { positions })).toBeNull();
  });

  it("takes one card for a one-card draw", () => {
    expect(ownDecks("one", { positions: [{ card: M[17]!, reversed: true }] })).toEqual([{ stage: "single", order: [M[17]], orientations: ["reversed"] }]);
  });

  it("seals each deck with a fingerprint and every card picked", async () => {
    const decks = await sealedOwnDecks("three", { positions: pairs });
    expect(decks).toHaveLength(2);
    for (const d of decks!) {
      expect(d.fingerprint).toMatch(/^[0-9a-f]{32}$/);
      expect(d.picks).toEqual([0, 1, 2]);
    }
    expect(await sealedOwnDecks("one", { positions: [] })).toBeNull();
  });
});
