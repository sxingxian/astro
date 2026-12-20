import { expect, test } from "@playwright/test";

// Every page, at a phone and a laptop width, never scrolls sideways: not on load, not while scrolling down through the
// scroll scenes (which move pictures left and right), and not after reaching the bottom.

const PAGES = ["/", "/tarot/", "/oracle-cards/", "/guidance-cards/", "/zi-wei-dou-shu/", "/zh/", "/zh/tarot/", "/zh/oracle-cards/", "/zh/guidance-cards/", "/zh/zi-wei-dou-shu/"];

for (const width of [360, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    for (const path of PAGES) {
      test(`${path} never scrolls sideways`, async ({ page }) => {
        await page.goto(path);
        await page.waitForTimeout(800);
        const check = async (where: string) => {
          const [scrollWidth, scrollX] = await page.evaluate(() => [document.documentElement.scrollWidth, window.scrollX]);
          expect(scrollWidth, `page width ${where}`).toBeLessThanOrEqual(width);
          expect(scrollX, `sideways scroll ${where}`).toBe(0);
        };
        await check("on load");
        // A sideways swipe must not move the page either.
        await page.mouse.move(width / 2, 400);
        await page.mouse.wheel(300, 0);
        await page.waitForTimeout(200);
        await check("after a sideways wheel");
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < height; y += 1600) {
          await page.mouse.wheel(0, 1600);
          await page.waitForTimeout(250);
          await check(`at ${y + 1600}px down`);
        }
      });
    }
  });
}

test("each service page names itself, links home and carries its own questions", async ({ page }) => {
  for (const [path, h1] of [["/tarot/", /tarot/i], ["/oracle-cards/", /oracle/i], ["/guidance-cards/", /guidance/i], ["/zi-wei-dou-shu/", /Zi Wei/i]] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://astro.midnightpoetry.studio${path}`);
    await expect(page.locator("details.faq")).toHaveCount(5);
    const json = await page.locator('script[type="application/ld+json"]').textContent();
    const types = (JSON.parse(json!)["@graph"] as { "@type": string }[]).map((n) => n["@type"]);
    expect(types).toContain("BreadcrumbList");
    expect(types).toContain("FAQPage");
  }
});
