import { expect, type Page } from "@playwright/test";
import { signUpVerified, sql, test, uniqueEmail } from "./helpers";

/** This machine draws on its processor, which the app turns down for being slow: here it says it's a graphics chip. */
const withGraphics = (page: Page) =>
  page.addInitScript(() => {
    const p = WebGL2RenderingContext.prototype;
    const real = p.getParameter;
    p.getParameter = function (n: number) { return n === 0x9246 || n === this.RENDERER ? "Test GPU" : real.call(this, n); };
    const open = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, k: string, o?: object) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: object) { return open.call(this, k, { ...o, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true }); } as typeof HTMLCanvasElement.prototype.getContext;
  });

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
    });
    await withGraphics(page);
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

// Reported 24 Dec with a screenshot: coming from Numbers, the world stayed low, under the cards' feet, and it had jumped there.
test("from Numbers to Today and back, the world glides from one place to the other and arrives", async ({ page }) => {
  await sql`insert into app_setting (key, value) values ('numbers_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUpVerified(page, uniqueEmail("glide"));
    await page.goto("/numbers");
    await page.evaluate(() => fetch("/api/numbers/me", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ birth: "1990-05-14", calculateAs: "male", expression: null, sounds: false, understood: true }) }));
    await page.reload();
    await expect(page.locator(".day-orb")).toBeVisible();
    const stands = () => page.evaluate(() => {
      const w = document.querySelector("[data-world] .world-plain")!.getBoundingClientRect();
      const to = document.querySelector(".hero-edge, .day-orb")!.getBoundingClientRect();
      return { top: Math.round(w.top), off: Math.abs(w.top - to.top) };
    });
    await expect.poll(async () => (await stands()).off).toBeLessThan(1.5);
    for (const [name, mark] of [["Today", ".hero-edge"], ["Numbers", ".day-orb"], ["Today", ".hero-edge"]] as const) {
      await page.evaluate(() => {
        const w = window as unknown as { tops: number[] };
        w.tops = [];
        const world = document.querySelector("[data-world] .world-plain")!;
        const tick = () => (w.tops.push(world.getBoundingClientRect().top), requestAnimationFrame(tick));
        tick();
      });
      await page.getByRole("navigation", { name: "App" }).getByRole("link", { name, exact: true }).click();
      await page.locator(mark).waitFor({ state: "attached" });
      await page.waitForTimeout(1500);
      await expect.poll(async () => (await stands()).off, { message: `${name}: at its place`, timeout: 3000 }).toBeLessThan(1.5); // a slow machine needs longer
      const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops);
      const travel = Math.abs(tops.at(-1)! - tops[0]!);
      const leap = Math.max(...tops.slice(1).map((t, i) => Math.abs(t - tops[i]!)));
      expect(travel).toBeGreaterThan(150);
      expect(leap, `${name}: no jump in one picture`).toBeLessThan(travel * 0.35);
    }
  } finally {
    await sql`delete from app_setting where key = 'numbers_enabled'`;
  }
});

// Reported 24 Dec with a screenshot: after switching to another app and back, the sky was a white sheet for good. Phones
// take the graphics away from pages in the background.
test("when the phone takes the graphics away, the plain night shows, and the living world comes back", async ({ page }) => {
  await page.addInitScript(() => {
    const open = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, k: string, o?: object) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: object) {
      const g = open.call(this, k, o);
      if (k === "webgl2" && g) ((window as unknown as { taps?: Set<WEBGL_lose_context> }).taps ??= new Set()).add((g as WebGL2RenderingContext).getExtension("WEBGL_lose_context")!);
      return g;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await withGraphics(page);
  await page.goto("/today");
  const living = page.locator("html[data-sky]");
  await expect(living).toBeAttached();
  const shown = () => page.evaluate(() => [...document.querySelectorAll("canvas")].slice(0, 2).map((c) => getComputedStyle(c)).map((s) => s.visibility === "visible" && Number(s.opacity) > 0));
  await expect.poll(shown).toEqual([true, true]);
  await page.evaluate(() => (window as unknown as { taps: Set<WEBGL_lose_context> }).taps.forEach((x) => x.loseContext()));
  await expect(living).not.toBeAttached();
  await expect.poll(shown).toEqual([false, false]);
  await expect(page.locator(".world-plain")).toHaveCSS("opacity", "1");
  await page.evaluate(() => (window as unknown as { taps: Set<WEBGL_lose_context> }).taps.forEach((x) => x.restoreContext()));
  await expect(living).toBeAttached();
  await expect.poll(shown).toEqual([true, true]);
});
