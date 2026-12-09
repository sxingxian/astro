import { expect, type Page } from "@playwright/test";
import { pickCard, signUpVerified, test, uniqueEmail } from "./helpers";

// Stage 2: moving between screens keeps the app in the page, so the frame never disappears and nothing goes blank.

/** Marks the page; the mark survives only if no full page load happens. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
const kept = (page: Page) => page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept === true);

test("tapping the tabs opens each screen in place, with the tabs on screen the whole time and one session call", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerified(page, uniqueEmail("nav"));
  const sessions: string[] = [];
  page.on("request", (r) => new URL(r.url()).pathname === "/api/session" && sessions.push(r.url()));
  await page.goto("/today");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await mark(page);

  const tabs = page.getByRole("navigation", { name: "App" });
  // Account is the round button at the top right on phones, not a tab (Numbers spec §2).
  const account = page.getByRole("banner").getByRole("link", { name: "Account", exact: true });
  await account.click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  await expect(tabs).toBeVisible();
  await expect(account).toHaveAttribute("aria-current", "page");

  for (const [name, heading, url] of [["Journal", "Journal", /\/journal$/], ["Ask", "What would you like to ask?", /\/ask$/], ["Today", null, /\/today$/]] as const) {
    await tabs.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(tabs).toBeVisible();
    if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(tabs.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
  expect(await kept(page)).toBe(true);
  expect(sessions).toHaveLength(1);

  // A filter change re-reads the list in place.
  await tabs.getByRole("link", { name: "Journal", exact: true }).click();
  await page.getByRole("link", { name: "One card", exact: true }).click();
  await expect(page).toHaveURL(/filter=one/);
  await expect(page.getByRole("link", { name: "One card", exact: true })).toHaveAttribute("aria-current", "page");
  expect(await kept(page)).toBe(true);
});

test("after a draw, the reading opens in place; its back arrow returns to Today", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerified(page, uniqueEmail("navdraw"));
  await page.goto("/today");
  await mark(page);
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await expect(page).toHaveURL(/\/draw\/one/);
  await pickCard(page, 12, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\//);
  expect(await kept(page)).toBe(true);

  // Liquid glass reading (owner, 6 Dec): the reading draws its own glass top bar with the date (board L3).
  const bar = page.locator(".glass-bar");
  await expect(bar.getByText(/^\d{2} [A-Z][a-z]{2} \d{4}$/)).toBeVisible();
  await bar.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/(today|draw\/one)$/);
  expect(await kept(page)).toBe(true);
});

test("every phone screen has a top bar: the logo on main screens, back and a name on deeper ones", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/journal/patterns");
  await page.goto("/ask");
  const bar = page.getByRole("banner");
  await expect(bar.getByRole("link", { name: "Astro" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.goto("/terms");
  await expect(bar.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/today");
  await expect(bar.getByText("Terms of use")).toBeVisible();

  await page.goto("/no-such-screen");
  await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "App" })).toBeVisible();
});

test("on desktop every screen's content starts at the same place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signUpVerified(page, uniqueEmail("edge"));
  const edges: Record<string, number> = {};
  for (const path of ["/today", "/journal", "/journal/patterns", "/account", "/ask", "/terms"]) {
    await page.goto(path);
    const box = await page.locator("main [data-page]:not([aria-busy])").first().boundingBox();
    edges[path] = Math.round(box?.x ?? -1);
  }
  expect(new Set(Object.values(edges)), JSON.stringify(edges)).toEqual(new Set([edges["/today"]]));
});

test("the skip link still jumps to the content", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("moving to another screen keeps the current one up, with the loading line on, until the next one is ready", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerified(page, uniqueEmail("hold"));
  await page.goto("/today");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // A little slower than usual, but quicker than the hold.
  await page.route("**/api/journal?*", async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.continue();
  });
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __seen: string[] }).__seen = seen;
    const tick = () => {
      const main = document.querySelector("main");
      const line = document.querySelector(".progress-line")?.classList.contains("is-on") ? "line" : "";
      seen.push(`${main?.querySelector("[aria-busy]") ? "busy" : main?.querySelector("h1")?.textContent ?? "blank"}|${line}`);
      if (seen.length < 600) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  expect(seen.some((s) => s.startsWith("busy") || s.startsWith("blank|"))).toBe(false);
  expect(seen.some((s) => !s.startsWith("Journal") && s.endsWith("|line"))).toBe(true);
});

test("a slow screen switches over after a moment and shows a placeholder shaped like it", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerified(page, uniqueEmail("slow"));
  await page.goto("/today");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.route("**/api/journal?*", async (route) => {
    await new Promise((r) => setTimeout(r, 2_000));
    await route.continue();
  });
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page.locator('[data-skeleton="list"]')).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  await expect(page.locator("[data-skeleton]")).toHaveCount(0);
});

/** Records, from the first paint, whether the error screen ever appears. */
const watchForError = (page: Page) =>
  page.addInitScript(() => {
    // Kept in the tab's storage so it survives the page loads on the way to sign-in.
    new MutationObserver(() => {
      if (document.body?.innerText.includes("Something went wrong")) sessionStorage.setItem("sawError", "1");
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
const sawError = (page: Page) => page.evaluate(() => sessionStorage.getItem("sawError") === "1");

test("signed out, a signed-in screen goes straight to sign-in and back after signing in, with no error screen", async ({ page }) => {
  const email = uniqueEmail("next");
  await signUpVerified(page, email);
  await page.context().clearCookies();
  await watchForError(page);

  await page.goto("/journal");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fjournal$/);
  expect(await sawError(page)).toBe(false);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery staple");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
});

test("signed out, tapping Journal opens sign-in without asking for the journal", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await watchForError(page);
  const asked: string[] = [];
  page.on("request", (r) => new URL(r.url()).pathname === "/api/journal" && asked.push(r.url()));
  await page.goto("/today");
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fjournal$/);
  expect(asked).toEqual([]);
  expect(await sawError(page)).toBe(false);
});

test("a session that ends mid-use goes to sign-in without flashing the error screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpVerified(page, uniqueEmail("expired"));
  await watchForError(page);
  await page.goto("/today");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.context().clearCookies();
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fjournal$/);
  expect(await sawError(page)).toBe(false);
});
