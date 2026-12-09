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
});
