import { expect, test, type Page } from "@playwright/test";

/** The transforms of the scroll scenes' moving parts: the opening's three ways and the three-ways picture. */
async function sceneSamples(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-anim="hero-guide"], [data-anim="hero-tarot"], [data-anim="hero-chart"], [data-anim="ways-tarot"], [data-anim="ways-guide"]'))
      .map((el) => getComputedStyle(el).transform)
      .join("|")
  );
}

/** Scrolls by the mouse wheel in steps, sampling the scenes after each. */
async function scrollSamples(page: Page, steps: number) {
  const samples = [await sceneSamples(page)];
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(600);
    samples.push(await sceneSamples(page));
  }
  return samples;
}

test.describe("default motion", () => {
  test("smooth scroll is on and the three ways drift apart as you scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/lenis/);
    await page.waitForTimeout(2500);
    await page.mouse.move(720, 450);
    const samples = await scrollSamples(page, 3);
    expect(new Set(samples).size).toBeGreaterThan(1);
  });

  test("the hero card stays card-sized while it enters and follows the pointer", async ({ page }) => {
    await page.goto("/");
    const card = page.locator('[data-anim="hero-card"]');
    let maxWidth = 0;
    for (let i = 0; i < 14; i++) {
      await page.mouse.move(600 + i * 3, 80 + i);
      maxWidth = Math.max(maxWidth, (await card.boundingBox())?.width ?? 0);
      await page.waitForTimeout(90);
    }
    // The card is 128px wide; tilt and bob may add a little, never a screen-wide ray.
    expect(maxWidth).toBeLessThan(170);
  });

  test("headline descenders are not clipped by the reveal masks", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(2000);
    const clipped = await page.locator("#h-sky .line").evaluateAll((els) => els.filter((el) => el.scrollHeight > el.clientHeight).length);
    expect(clipped).toBe(0);
  });

  test("the ways picture shows the right thing at each step", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const opacity = (name: string) => page.locator(`[data-anim="${name}"]`).evaluate((el) => Number(getComputedStyle(el).opacity));
    const steps = page.locator(".ways-step");
    const expected = [
      { "ways-tarot": 1, "ways-oracle": 0, "ways-guide": 0, "ways-chart": 0 },
      { "ways-tarot": 0, "ways-oracle": 1, "ways-guide": 0, "ways-chart": 0 },
      { "ways-tarot": 0, "ways-oracle": 0, "ways-guide": 1, "ways-chart": 0 },
      { "ways-tarot": 0, "ways-oracle": 0, "ways-guide": 0, "ways-chart": 1 }
    ];
    for (const [i, want] of expected.entries()) {
      await steps.nth(i).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(page.locator("#ways")).toHaveAttribute("data-step", String(i + 1));
      // The scrubbed timeline catches up a moment after the scroll stops.
      for (const [name, value] of Object.entries(want)) await expect.poll(() => opacity(name), { message: `${name} at step ${i + 1}` }).toBeCloseTo(value, 1);
    }
  });

  test("keyboard anchor navigation focuses the target section", async ({ page }) => {
    await page.goto("/");
    await page.locator('.hero-ways a[href="#tarot"]').focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#tarot")).toBeFocused();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("every section is visible straight away, without scrolling or fading", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-motion", /.+/);
    const opacities = await page.locator('[data-anim="reveal"]').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === "1")).toBe(true);
  });

  test("no smooth scroll, nothing moves with the scroll, all content revealed", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    await page.mouse.move(720, 450);
    const samples = await scrollSamples(page, 3);
    expect(new Set(samples).size).toBe(1);

    for (const id of ["ways", "tarot", "guidance", "ziwei", "thread", "promise", "deeper"]) {
      await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(700);
    const opacities = await page.locator('[data-anim="reveal"]').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(opacities.every((o) => o === "1")).toBe(true);
  });
});
