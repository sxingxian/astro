import { expect, test, type Page } from "@playwright/test";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

const PAGES = ["/admin", "/admin/orders", "/admin/readers", "/admin/earnings", "/admin/reviews", "/admin/pricing", "/admin/text", "/admin/cards", "/admin/ai", "/admin/settings", "/admin/users", "/admin/team", "/admin/audit"];

test.beforeEach(async ({ page }) => ownIp(page));

/** Nothing on the page is wider than the screen, so it never scrolls sideways. */
async function fitsWidth(page: Page, path: string) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect.soft(scroll, `${path} scrolls sideways`).toBeLessThanOrEqual(client + 1);
}

test("on a phone every portal page fits the screen, with its title near the top and the menu behind a button", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-phone-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of PAGES) {
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 });
    await expect(title, path).toBeVisible();
    expect.soft((await title.boundingBox())!.y, `${path}: title pushed down`).toBeLessThan(160);
    await expect(page.getByRole("navigation", { name: "Admin" }), path).toBeHidden();
    await fitsWidth(page, path);
    if (process.env.SHOTS) await page.screenshot({ path: `/tmp/phone${path.replaceAll("/", "-")}.png`, fullPage: true });
  }
});

test("the phone menu opens, lists the pages, and closes after choosing one", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-menu-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByText(owner.email)).toBeVisible();
  await menu.getByRole("link", { name: "Readers" }).click();
  await expect(page).toHaveURL(/\/admin\/readers$/);
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("on a computer the side menu shows and there's no menu button", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-wide-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu" })).toHaveCount(0);
});
