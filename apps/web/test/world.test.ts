import { describe, expect, it } from "vitest";
import { hero, type Hero } from "../src/world/hero";
import { between, glide, holdTo, lowHeight, placeWorld } from "../src/world/place";

const at = (v: Partial<Parameters<typeof placeWorld>[0]>) => placeWorld({ width: 390, height: 844, safeArea: 0, scroll: 0, heroTop: 542, shown: 1, risen: 1, ...v });

describe("where the glass world stands", () => {
  it("rises to Today's edge, and sinks to the menu as the page scrolls", () => {
    expect(at({})).toMatchObject({ top: 542, rise: 1 });
    expect(at({ scroll: 844 })).toMatchObject({ top: 844 - 128, rise: 0 });
    const half = at({ scroll: 180 });
    expect(half.top).toBeGreaterThan(542);
    expect(half.top).toBeLessThan(844 - 128);
  });
  it("stays low on other screens, clear of the phone's own bar", () => {
    expect(at({ risen: 0, safeArea: 34 }).top).toBe(844 - 162);
    expect(844 - at({ risen: 0, width: 1280 }).top).toBe(lowHeight(1280));
  });
  it("fills the circle a reading gives it, and moves with the page", () => {
    expect(at({ orb: { x: 380, y: 250, r: 150 }, scroll: 900 })).toMatchObject({ x: 380, top: 100, radius: 150 });
  });
  it("scrolls away with a page that has no menu", () => {
    expect(at({ leaves: true, scroll: 100 }).top).toBe(442);
  });
  it("is off the screen when it's away", () => {
    expect(at({ risen: 0, shown: 0 }).top).toBeGreaterThan(844);
  });
  it("stays on the bottom edge while the address bar slides away, and with the card while it's risen", () => {
    const box = 956; // as tall as the window gets; 859 is with the address bar showing (the owner's tablet, 24 Dec)
    for (const view of [859, 900, 956]) {
      const low = at({ width: 1600, height: view, risen: 0 });
      const { bottom, shift } = holdTo(low, view, box);
      expect({ bottom, top: low.top + shift }).toEqual({ bottom: true, top: box - lowHeight(1600) }); // the same place in the box throughout
    }
    expect(holdTo(at({ height: 747 }), 747, 844)).toEqual({ bottom: false, shift: 0 });
    // Gone (a reading screen): below the box itself, so nothing peeks out as the window grows.
    const away = at({ height: 747, risen: 0, shown: 0 });
    expect(away.top + holdTo(away, 747, 844).shift).toBeGreaterThan(844);
  });
});

describe("moving from one screen to another", () => {
  it("glides from a circle to a horizon, gently at first, never past it", () => {
    const [a, b] = [at({ orb: { x: 195, y: 250, r: 126 } }), at({})];
    expect(between(a, b, 0)).toMatchObject({ top: 124, whole: 1 });
    expect(between(a, b, 1)).toEqual(b);
    const steps = Array.from({ length: 80 }, (_, i) => glide(i * 16.7));
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(1);
    expect(steps.every((v, i) => i === 0 || (v >= steps[i - 1]! && v - steps[i - 1]! < 0.06))).toBe(true);
  });
  it("lets a screen take away only its own place, however late it leaves", () => {
    const [numbers, today] = [{}, {}] as Hero[];
    const leaveNumbers = hero.set(numbers!);
    const leaveToday = hero.set(today!);
    leaveNumbers();
    expect(hero.get()).toBe(today);
    leaveToday();
    expect(hero.get()).toBeNull();
  });
});
