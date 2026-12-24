import { describe, expect, it } from "vitest";
import { lowHeight, placeWorld } from "../src/world/place";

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
});
