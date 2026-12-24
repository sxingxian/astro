import { expect, type Page } from "@playwright/test";
import { openPicked, pickCard, seedPaidSetup, signUpVerified, test, uniqueEmail } from "./helpers";

// Reported 24 Dec with a screenshot: leaving an AI reading while it was being written, Ask stayed on "Loading". The
// phone's connection had frozen (no answer, no failure) for 66 seconds, with 21 of the reading's own requests waiting.
async function freeze(page: Page) {
  const asked: string[] = [];
  let thaw = () => {};
  let open = false;
  const thawed = new Promise<void>((r) => (thaw = r));
  await page.route("**/api/**", async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    if (!open) await thawed;
    await route.continue().catch(() => undefined); // the page may have stopped waiting
  });
  /** A new connection: new requests get through, the old ones stay frozen. */
  const reconnect = () => void (open = true);
  return { asked, thaw, reconnect };
}

test("on a frozen connection, leaving a reading being written shows Ask as it was, and its requests don't pile up", async ({ page }) => {
  test.setTimeout(120_000);
  await seedPaidSetup();
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("frozen"));
  await page.route(/\/api\/ask\/[0-9a-f-]{36}$/, async (route) => {
    const res = await route.fetch();
    const view = (await res.json()) as { status: string };
    await route.fulfill({ response: res, json: view.status === "ready" ? { ...view, status: "writing", step: "check_2" } : view });
  });
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What should I focus on?");
  await page.getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/pick$/, { timeout: 30_000 });
  await pickCard(page, 4, 78);
  await openPicked(page);
  const writing = page.getByRole("heading", { name: "Reading your cards" });
  await expect(writing).toBeVisible();
  const reading = new URL(page.url()).pathname;
  // Ask, then back to the reading, so both have been seen.
  const tab = (name: string) => page.getByRole("navigation", { name: "App" }).getByRole("link", { name, exact: true });
  await tab("Ask").click();
  await expect(page.getByLabel("Your question")).toBeVisible();
  await page.goBack();
  await expect(writing).toBeVisible();

  const line = await freeze(page);
  await page.waitForTimeout(7000);
  expect(line.asked.filter((p) => p === `/api${reading}`).length, "one request at a time").toBeLessThanOrEqual(1);
  await tab("Ask").click();
  await expect(page.getByLabel("Your question")).toBeVisible({ timeout: 2500 });
  line.thaw();
});

test("a screen not seen before says it's taking long and offers Try again, which loads it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("frozen-new"));
  await page.goto("/today");
  await expect(page.locator("main h1")).toBeVisible();
  const line = await freeze(page);
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page.getByText("This is taking longer than usual.")).toBeVisible({ timeout: 9000 });
  line.reconnect();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Journal/ })).toBeVisible();
});
