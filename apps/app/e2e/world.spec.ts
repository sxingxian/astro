import { expect } from "@playwright/test";
import { test } from "./helpers";

// Browsers with an address bar that slides away: the visible window (innerHeight) is shorter than 100vh while it shows, and
// changes as you scroll, long before the page is laid out again (reported 24 Dec: the world hung above the bottom, cut off).
test("the glass world's box always reaches the bottom, whatever the address bar does", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { bar: number }).bar = 97;
    Object.defineProperty(window, "innerHeight", { get: () => document.documentElement.clientHeight - (window as unknown as { bar: number }).bar });
  });
  const slide = (bar: number) => page.evaluate((b) => { (window as unknown as { bar: number }).bar = b; window.visualViewport!.dispatchEvent(new Event("resize")); }, bar);
  const world = page.locator("[data-world] .world-plain");
  const top = async () => (await world.boundingBox())!.y;
  for (const [width, height] of [[390, 844], [1600, 956]] as const) {
    await page.setViewportSize({ width, height });
    const low = height - (width < 1024 ? 128 : 74);
    await page.goto("/ask");
    await expect.poll(top).toBeCloseTo(low, 0);
    for (const bar of [60, 20, 0, 97]) {
      await slide(bar);
      await expect.poll(top).toBeCloseTo(low, 0); // still on the bottom edge
      expect(await page.locator("[data-world]").boundingBox()).toMatchObject({ y: 0, height });
    }
    // Today: on the deck's edge at first, then down to the same low place.
    await page.goto("/today");
    const edge = page.locator(".hero-edge");
    await edge.waitFor({ state: "attached" });
    await expect.poll(async () => Math.abs((await top()) - (await edge.evaluate((e) => e.getBoundingClientRect().top)))).toBeLessThan(1.5);
    await page.evaluate(() => window.scrollTo(0, 9999));
    if ((await page.evaluate(() => window.scrollY)) > height * 0.42) await expect.poll(top).toBeCloseTo(low, 0);
  }
});

// Reported 24 Dec: the world and the light behind the card stood still. Data Saver had stopped them; only Reduce Motion may.
for (const calm of [false, true])
  test(`the world, its sky and today's card ${calm ? "stand still with motion turned off" : "keep moving, with Data Saver on too"}`, async ({ page }) => {
    if (calm) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", { value: { saveData: true } });
      // This machine draws on its processor, which the app turns down for being slow: here it says it's a graphics chip.
      const p = WebGL2RenderingContext.prototype;
      const real = p.getParameter;
      p.getParameter = function (n: number) { return n === 0x9246 || n === this.RENDERER ? "Test GPU" : real.call(this, n); };
      const open = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, k: string, o?: object) => RenderingContext | null;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: object) { return open.call(this, k, { ...o, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true }); } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto("/today");
    await expect(page.locator("html[data-sky]")).toBeAttached(); // both painters started: their drawing code is sound
    await page.waitForTimeout(2500); // the world has risen
    const looks = () => page.evaluate(() => [...document.querySelectorAll("canvas")].map((c) => c.toDataURL()).concat(getComputedStyle(document.querySelector(".hero-card .sway")!).transform));
    const before = await looks();
    await page.waitForTimeout(1200);
    const after = await looks();
    expect(before.length).toBe(3); // the sky, the world and the card
    expect(after.map((x, i) => x !== before[i])).toEqual([!calm, !calm, !calm]);
  });
