import { expect, test } from "@playwright/test";

// Plan 5 Part 4a: /zh/ is the whole landing page in Chinese, and the two pages name each other.

test("the Chinese page: Chinese wording, its own language, links into the app in Chinese", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/zh/");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\p{Script=Han}/u);
  await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute("href", "https://astro.midnightpoetry.studio/");
  const cta = page.getByRole("link", { name: /\p{Script=Han}/u }).filter({ has: page.locator(":scope") }).first();
  await expect(cta).toBeVisible();
  for (const a of await page.locator('a[href^="https://astroapp."]').all()) expect(await a.getAttribute("href")).toMatch(/[?&]lang=zh$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.locator("header").getByRole("link", { name: "English", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("header").getByRole("link", { name: "中文", exact: true })).toHaveAttribute("href", "/zh/");
});
