import { describe, expect, it } from "vitest";
import { DEFAULT_DATE_WEIGHTS, DEFAULT_PERSONAL_POINTS, DEFAULT_PERSONAL_WEIGHTS, DEFAULT_DATE_POINTS, dateWeights, personalNumbers, personalWeights, readDatePoints, readPersonalPoints } from "../src/index.ts";

describe("points per layer", () => {
  it("round-trips the defaults to the engine's own weights", () => {
    expect(personalWeights(readPersonalPoints(JSON.parse(JSON.stringify(DEFAULT_PERSONAL_POINTS))))).toEqual({ ...DEFAULT_PERSONAL_WEIGHTS, sounds: { 8: 2, 9: 1, 6: 1, 4: -3 } });
    expect(dateWeights(readDatePoints(DEFAULT_DATE_POINTS))).toEqual({ ...DEFAULT_DATE_WEIGHTS, sounds: { 8: 2, 9: 1, 6: 1, 4: -3 } });
  });

  it("refuses anything but whole numbers from −5 to 5, and unknown or missing layers", () => {
    const bad = [
      { ...DEFAULT_PERSONAL_POINTS, lifePath: 6 },
      { ...DEFAULT_PERSONAL_POINTS, lifePath: 1.5 },
      { ...DEFAULT_PERSONAL_POINTS, lifePath: "3" },
      { ...DEFAULT_PERSONAL_POINTS, jitter: 0 },
      { ...DEFAULT_PERSONAL_POINTS, sounds: { ...DEFAULT_PERSONAL_POINTS.sounds, 7: 1 } },
      { ...DEFAULT_PERSONAL_POINTS, sounds: { 8: 2 } },
      (({ lifePath: _, ...rest }) => rest)(DEFAULT_PERSONAL_POINTS),
      { ...DEFAULT_PERSONAL_POINTS, taste: -1 },
      null,
      []
    ];
    for (const b of bad) expect(() => readPersonalPoints(b)).toThrow(RangeError);
  });

  it("gives the same numbers as before with the default points (stored keys are strings)", async () => {
    const args = { userId: "u1", profile: { birth: "1990-05-14", calculateAs: "male" as const, expression: null, sounds: true }, today: "2026-12-09", key: "test-secret" };
    const stored = personalWeights(readPersonalPoints(JSON.parse(JSON.stringify(DEFAULT_PERSONAL_POINTS))));
    expect(await personalNumbers({ ...args, weights: stored })).toEqual(await personalNumbers(args));
  });

  it("reads versions published before the taste layer with its default", () => {
    const old = (({ taste: _, ...rest }) => rest)(DEFAULT_PERSONAL_POINTS);
    expect(readPersonalPoints(old).taste).toBe(3);
  });
});

describe("your taste", () => {
  const args = { userId: "u1", profile: { birth: "1990-05-14", calculateAs: "male" as const, expression: null, sounds: true }, today: "2026-12-09", key: "test-secret" };

  it("changes nothing without marks, or with marks that net to zero", async () => {
    const plain = await personalNumbers(args);
    expect(await personalNumbers({ ...args, taste: Array(10).fill(0) })).toEqual(plain);
  });

  it("adds capped points per digit, with its own reason", async () => {
    const r = await personalNumbers({ ...args, taste: [0, 0, 0, 0, 0, 0, 0, 0, 0, 7] });
    const plain = await personalNumbers(args);
    expect(r.digits[9]!.score).toBe(plain.digits[9]!.score + 3);
    expect(r.digits[9]!.why.at(-1)).toEqual(["taste", 3]);
    const down = await personalNumbers({ ...args, taste: [0, 0, 0, 0, -2, 0, 0, 0, 0, 0] });
    expect(down.digits[4]!.why.at(-1)).toEqual(["taste", -2]);
  });

  it("follows the owner's cap; 0 turns it off", async () => {
    const off = await personalNumbers({ ...args, weights: { ...DEFAULT_PERSONAL_WEIGHTS, taste: 0 }, taste: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5] });
    expect(off).toEqual(await personalNumbers(args));
  });

  it("refuses a taste that isn't 10 whole numbers", async () => {
    for (const t of [[1], Array(10).fill(0.5), Array(11).fill(0)]) await expect(personalNumbers({ ...args, taste: t })).rejects.toThrow(RangeError);
  });
});
