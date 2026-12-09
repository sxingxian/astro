import { describe, expect, it } from "vitest";
import { type NumbersProfile, dateNumbers, personalNumbers } from "../src/index.ts";
import { reduce } from "../src/numerology.ts";
import type { FourDigitPick, SetPick } from "../src/picks.ts";

const KEY = "rules-test-key-0123456789";

function checkFour(four: FourDigitPick[]) {
  expect(four).toHaveLength(5);
  expect(four[0]!.resonance).toBe(100);
  const sorted = (s: string) => [...s].sort().join("");
  four.forEach((p, i) => {
    expect(p.value).toMatch(/^\d{4}$/);
    const counts = [...p.value].reduce<Record<string, number>>((c, ch) => ({ ...c, [ch]: (c[ch] ?? 0) + 1 }), {});
    expect(Math.max(...Object.values(counts))).toBeLessThanOrEqual(2);
    for (const q of four.slice(0, i)) {
      expect(sorted(p.value)).not.toBe(sorted(q.value));
      expect([...p.value].filter((ch, k) => ch !== q.value[k]).length).toBeGreaterThanOrEqual(2);
    }
  });
}

function checkSets(sets: SetPick[]) {
  expect(sets).toHaveLength(5);
  expect(sets[0]!.resonance).toBe(100);
  sets.forEach((s, i) => {
    expect(s.main).toHaveLength(6);
    expect(new Set(s.main).size).toBe(6);
    expect([...s.main].sort((a, b) => a - b)).toEqual(s.main);
    for (const n of [...s.main, s.extra]) expect(n >= 1 && n <= 49 && Number.isInteger(n)).toBe(true);
    expect(s.main.filter((n) => n > 31).length).toBeGreaterThanOrEqual(2);
    expect(new Set(s.main.map((n) => Math.floor(n / 10))).size).toBeGreaterThanOrEqual(3);
    expect(s.main).not.toContain(s.extra);
    for (const t of sets.slice(0, i)) {
      expect(s.main.filter((n) => t.main.includes(n)).length).toBeLessThanOrEqual(2);
      expect(s.extra).not.toBe(t.extra);
    }
  });
}

describe("rules hold for many people and days", () => {
  it("personal: 60 birth dates × 25 days, both ways of calculating", async () => {
    for (let u = 0; u < 60; u++) {
      const profile: NumbersProfile = {
        birth: `${1940 + u}-${String(1 + (u % 12)).padStart(2, "0")}-${String(1 + ((u * 7) % 28)).padStart(2, "0")}`,
        calculateAs: u % 2 ? "male" : "female",
        expression: u % 3 ? null : [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33][u % 12]!,
        sounds: u % 5 !== 0,
      };
      for (let k = 0; k < 25; k++) {
        const today = new Date(Date.UTC(2026, 0, 1 + k * 15)).toISOString().slice(0, 10);
        const r = await personalNumbers({ userId: `user-${u}`, profile, today, key: KEY });
        checkFour(r.fourDigit);
        checkSets(r.sets);
        expect(reduce(r.numberOfTheDay)).toBe(r.core.personalDay);
        expect(r.week).toHaveLength(7);
        for (const w of r.week) expect(reduce(w.number)).toBe(w.personalDay);
        expect(r.luckyDigits).toHaveLength(4);
      }
    }
  }, 120_000);

  it("date: every day of 2027", async () => {
    for (let k = 0; k < 365; k++) {
      const date = new Date(Date.UTC(2027, 0, 1 + k)).toISOString().slice(0, 10);
      const r = await dateNumbers({ date, key: KEY });
      checkFour(r.fourDigit);
      checkSets(r.sets);
      expect(reduce(r.numberOfTheDay)).toBe(r.universalDay);
    }
  }, 120_000);
});

describe("seeding", () => {
  const profile: NumbersProfile = { birth: "1985-03-21", calculateAs: "female", expression: 7, sounds: true };

  it("is the same for the same person, day and key", async () => {
    const a = await personalNumbers({ userId: "a", profile, today: "2026-12-09", key: KEY });
    const b = await personalNumbers({ userId: "a", profile, today: "2026-12-09", key: KEY });
    expect(b).toEqual(a);
  });

  it("differs with another key, so numbers can't be worked out without it", async () => {
    const a = await personalNumbers({ userId: "a", profile, today: "2026-12-09", key: KEY });
    const b = await personalNumbers({ userId: "a", profile, today: "2026-12-09", key: "another-key-0123456789" });
    expect(b.sets).not.toEqual(a.sets);
    expect(b.numberOfTheDay).toBe(a.numberOfTheDay); // no randomness in the number of the day
  });

  it("gives two people with the same birth date different lists", async () => {
    const a = await personalNumbers({ userId: "a", profile, today: "2026-12-09", key: KEY });
    const b = await personalNumbers({ userId: "b", profile, today: "2026-12-09", key: KEY });
    expect(b.sets).not.toEqual(a.sets);
  });

  it("gives everyone the same list for a date", async () => {
    const a = await dateNumbers({ date: "2027-03-03", key: KEY });
    const b = await dateNumbers({ date: "2027-03-03", key: KEY });
    expect(b).toEqual(a);
  });

  it("lets sounds be switched off", async () => {
    const off = await personalNumbers({ userId: "a", profile: { ...profile, sounds: false }, today: "2026-12-09", key: KEY });
    expect(off.digits.flatMap((d) => d.why).some(([why]) => why === "sounds")).toBe(false);
  });
});

describe("input checks", () => {
  const ok: NumbersProfile = { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true };
  const run = (p: Partial<NumbersProfile>, today = "2026-12-09", userId = "u", key = KEY) =>
    personalNumbers({ userId, profile: { ...ok, ...p } as NumbersProfile, today, key });

  it("refuses impossible profiles and days", async () => {
    await expect(run({ birth: "1990-02-30" })).rejects.toThrow(RangeError);
    await expect(run({ birth: "1899-12-31" })).rejects.toThrow(RangeError);
    await expect(run({ calculateAs: "other" as never })).rejects.toThrow(RangeError);
    await expect(run({ expression: 10 })).rejects.toThrow(RangeError);
    await expect(run({ sounds: "yes" as never })).rejects.toThrow(RangeError);
    await expect(run({}, "2026-13-01")).rejects.toThrow(RangeError);
    await expect(run({ birth: "2027-01-01" })).rejects.toThrow(/after today/);
    await expect(run({}, "2026-12-09", "")).rejects.toThrow(RangeError);
    await expect(run({}, "2026-12-09", "u", "")).rejects.toThrow(RangeError);
    await expect(dateNumbers({ date: "tomorrow", key: KEY })).rejects.toThrow(RangeError);
  });
});
