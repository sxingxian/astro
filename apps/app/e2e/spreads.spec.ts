import { expect } from "@playwright/test";
import { openPicked, pickCard, seedPaidSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Professional reader plan, Part 5 (board 8): the free professional spreads, and reading every card upright.

test("Today offers more spreads; Two paths draws five cards and reads each position", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("spreads"));
  await page.goto("/today");
  const more = page.getByTestId("more-spreads");
  await expect(more.getByRole("heading", { name: "More spreads" })).toBeVisible();
  await expect(more).toContainText("Situation · Action · Outcome");
  await expect(more).toContainText("Mind · Body · Spirit");
  await more.getByRole("link", { name: "Draw: Two paths" }).click();
  await expect(page).toHaveURL(/\/draw\/spread\/paths$/);
  await expect(page.getByRole("heading", { name: "Choose 5 cards" })).toBeVisible();
  for (const n of [3, 15, 27, 41, 66]) await pickCard(page, n, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const reading = page.getByTestId("spread-reading");
  await expect(reading.getByRole("heading", { name: "Two paths", level: 1 })).toBeVisible();
  for (const pos of ["You now", "Path A", "Where A leads", "Path B", "Where B leads"]) await expect(reading.getByText(pos, { exact: true }).first()).toBeVisible();
  // One card at a time: the first place first, the others by their words.
  await expect(page.getByTestId("meaning-summary")).toHaveCount(5);
  await expect(page.getByTestId("meaning-summary").first()).toBeVisible();
  await page.getByRole("tab", { name: "Where B leads" }).click();
  await expect(page.getByTestId("meaning-summary").last()).toBeVisible();
  await expect(page.getByTestId("meaning-summary").first()).toBeHidden();
  await expect(page.getByTestId("reflect-question")).toHaveText(/\?$/);

  await page.goto("/today");
  await expect(page.getByTestId("more-spreads").getByRole("link", { name: "See today's reading" })).toHaveCount(1);
});

test("reading upright: Account's switch shows every card upright, and back again", async ({ page }) => {
  const email = uniqueEmail("upright");
  await signUpVerified(page, email);
  await page.goto("/draw/spread/sao");
  for (const n of [1, 2, 3]) await pickCard(page, n, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  // Make all three cards reversed, so the switch has something to change.
  await sql`update draw_deck set orientations = array_fill('reversed'::text, array[78]) where session_id = ${id}`;
  await page.reload();
  await expect(page.getByTestId("spread-reading").getByRole("heading", { level: 2, name: /reversed/i, includeHidden: true })).toHaveCount(3);

  await page.goto("/account");
  const toggle = page.getByRole("switch", { name: /Read with reversed cards/ });
  await expect(toggle).toBeChecked();
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/account/reversed") && r.ok());
  await toggle.click();
  await saved;
  await expect(page.getByText("Every card is read upright.")).toBeVisible();

  await page.goto(`/reading/${id}`);
  await expect(page.getByTestId("meaning-summary").first()).toBeVisible();
  await expect(page.getByTestId("spread-reading").getByRole("heading", { level: 2, name: /reversed/i, includeHidden: true })).toHaveCount(0);
  // The seal is unchanged: Verify still has the sealed orientations.
  await page.goto("/account");
  await page.getByRole("switch", { name: /Read with reversed cards/ }).click();
  await expect(page.getByText("Some cards come up reversed")).toBeVisible();
});

test("the Celtic Cross: offered on Ask for AI readings once priced, ten cards picked, each read in its position", async ({ page }) => {
  test.setTimeout(150_000);
  await seedPaidSetup();
  await signUpVerified(page, uniqueEmail("celtic"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What do I need to understand about this year?");
  // Not offered until the owner sets its price.
  await expect(page.getByRole("radio", { name: /Celtic Cross/ })).toHaveCount(0);

  for (const m of ["test", "live"] as const) {
    const tag = m === "test" ? "_test" : "";
    await sql`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('ai_reading', 'celtic', 'sgd', ${m}, 1500, ${`price_sgd_celtic${tag}`}), ('ai_reading', 'celtic', 'usd', ${m}, 1100, ${`price_usd_celtic${tag}`})`;
  }
  await fetch("http://127.0.0.1:8798/v1/test/amounts", { method: "POST", body: JSON.stringify({ price_sgd_celtic: 1500, price_usd_celtic: 1100, price_sgd_celtic_test: 1500, price_usd_celtic_test: 1100 }) });
  await page.reload();
  await page.getByLabel("Your question").fill("What do I need to understand about this year?");
  await page.getByRole("radio", { name: /Celtic Cross/ }).click();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Choose 10 cards" })).toBeVisible();
  for (const n of [2, 9, 17, 25, 33, 41, 49, 57, 65, 73]) await pickCard(page, n, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Celtic Cross").first()).toBeVisible();
  await expect(page.getByText("1. The heart of it")).toBeVisible();
  await expect(page.getByText("10. Where it's heading")).toBeVisible();
});
