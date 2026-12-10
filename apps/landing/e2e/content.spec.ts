import { expect, test } from "@playwright/test";

const DISCLAIMER = "For reflection and entertainment. Not a substitute for medical, legal or financial advice.";

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("renders every section, and the three ways at the top open theirs", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A card for today. A chart for your life.");
    for (const id of ["top", "ways", "tarot", "guidance", "ziwei", "thread", "seasons", "deeper", "why", "promise", "faq"]) {
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
    }
    const cta = page.getByRole("link", { name: "Draw today's card" }).first();
    await expect(cta).toHaveAttribute("href", "https://astroapp.midnightpoetry.studio/today");
    for (const title of ["Your daily card is free, forever", "No ads, no trackers", "Shuffles you can verify", "Your readings stay yours"]) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.getByText(DISCLAIMER)).toBeVisible();
    await expect(page.getByText("Priced in the app").first()).toBeVisible();
    await expect(page.locator("#why li")).toHaveCount(6);
    const ways = page.getByRole("list", { name: "Three ways to read" }).getByRole("link");
    await expect(ways).toHaveCount(3);
    for (const [i, name] of ["Guidance card", "Tarot", "Zi Wei Dou Shu"].entries()) await expect(ways.nth(i)).toHaveAccessibleName(name);
    expect(await ways.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual(["#guidance", "#tarot", "#ziwei"]);
    await expect(page.getByRole("link", { name: "Build my free chart" }).first()).toHaveAttribute("href", "https://astroapp.midnightpoetry.studio/chart");
    // "When you want more": each panel opens the app's Ask page with that option chosen.
    const deeper = page.locator("#deeper a");
    expect(await deeper.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
      "https://astroapp.midnightpoetry.studio/ask?kind=ai",
      "https://astroapp.midnightpoetry.studio/ask?kind=reader"
    ]);
  });

  test("questions open and close, and the first starts open", async ({ page }) => {
    await page.goto("/");
    const items = page.locator("#faq details");
    await expect(items).toHaveCount(9);
    await expect(items.first()).toHaveAttribute("open", "");
    const second = items.nth(1);
    await second.locator("summary").click();
    await expect(second).toHaveAttribute("open", "");
    await expect(second.locator("p").first()).toBeVisible();
  });
});

test.describe("search engines", () => {
  test("robots.txt, the sitemap, the share image and the IndexNow key are served", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://astro.midnightpoetry.studio/sitemap.xml");
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("<loc>https://astro.midnightpoetry.studio/zh/</loc>");
    const og = await request.get("/og/en.png");
    expect(og.ok()).toBe(true);
    expect(og.headers()["content-type"]).toContain("image/png");
    const { KEY } = await import("../scripts/indexnow.mjs");
    expect(await (await request.get(`/${KEY}.txt`)).text()).toBe(KEY);
  });

  test("the page carries structured data that parses, with the page's questions", async ({ page }) => {
    await page.goto("/");
    const json = await page.locator('script[type="application/ld+json"]').textContent();
    const types = (JSON.parse(json!)["@graph"] as { "@type": string }[]).map((n) => n["@type"]);
    expect(types).toEqual(["Organization", "WebSite", "WebApplication", "FAQPage"]);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://astro.midnightpoetry.studio/og/en.png");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("the footer links to the promise", async ({ page }) => {
    // Reduced motion jumps straight there, so the check doesn't depend on animation frames under load.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");
    const link = page.locator("footer").getByRole("link", { name: "Our promise" });
    await expect(link).toHaveAttribute("href", "#promise");
    await link.click();
    await expect(page).toHaveURL(/#promise$/);
    await expect(page.locator("section#promise")).toBeInViewport({ timeout: 10_000 });
  });

  test("has no horizontal scroll at 360px", async ({ page }) => {
    await page.goto("/");
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(360);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("all content is visible", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const opacities = await page.locator('[data-anim="reveal"]').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(opacities.length).toBeGreaterThan(10);
    expect(opacities.every((o) => o === "1")).toBe(true);
  });
});
