import { expect } from "@playwright/test";
import { pickCard, readerAccount, seedPaidSetup, seedReaderSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Paid Oracle readings, Part C (spec 2026-12-20 §7, §8, boards W6, W9), against the local stack's stand-in Stripe and
// AI gateway.

test.setTimeout(180_000);
test.beforeEach(async () => {
  await seedPaidSetup();
  await seedReaderSetup();
  await sql`insert into app_setting (key, value) values ('oracle_readings', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});
test.afterEach(async () => {
  await sql`delete from app_setting where key = 'oracle_readings'`;
});

test("Ask → Oracle three by AI: the person draws Keep, Release and Embrace; the reading shows the oracle cards", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("paid-oracle"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What should I keep this season?");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Oracle", exact: true }).click();
  const spread = page.getByRole("radiogroup", { name: "Spread" });
  await spread.getByRole("radio", { name: /Oracle three/ }).click();
  await expect(page.getByText("The same price as a tarot reading of the same spread.")).toBeVisible();
  await expect(page.getByTestId("ask-oracle-note")).toContainText("Oracle cards are read upright");
  // No guidance card with Oracle: the oracle cards are the reading.
  await expect(page.getByTestId("ask-guidance")).toHaveCount(0);
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();

  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Choose three oracle cards" })).toBeVisible();
  for (const n of [4, 19, 40]) await pickCard(page, n, 52);
  await page.getByRole("button", { name: "Turn the three cards" }).click();

  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Oracle three", { exact: false }).first()).toBeVisible();
  for (const p of ["Keep", "Release", "Embrace"]) await expect(page.getByText(p, { exact: true }).first()).toBeVisible();

  // Remembered for the next Ask; Today's switch is untouched.
  await page.goto("/ask");
  await expect(page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Oracle", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("Ask → Oracle with a real reader: only oracle readers can be chosen, and none means only the AI reading", async ({ page, browser }) => {
  const dan = await readerAccount(browser, "Daniel");
  await signUpVerified(page, uniqueEmail("paid-oracle-reader"));
  await page.goto("/ask");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Oracle", exact: true }).click();
  // Daniel reads tarot only, and he's the only reader: Oracle offers the AI reading alone.
  await expect(page.getByText("No oracle readers are available right now.", { exact: false })).toBeVisible();
  await expect(page.getByRole("radio", { name: /A real reader/ })).toBeDisabled();

  const mei = await readerAccount(browser, "Mei");
  await sql`update reader_profile set reads_oracle = true where user_id = ${mei.id}`;
  await page.reload();
  await page.getByText("A real reader", { exact: true }).click();
  await expect(page.getByRole("button", { name: /^Any oracle reader/ })).toBeVisible();
  const daniel = page.getByRole("button", { name: /^Daniel/ });
  await expect(daniel).toBeDisabled();
  await expect(daniel).toContainText("Reads tarot only");
  await expect(page.getByRole("button", { name: /^Mei/ })).toBeEnabled();
  // The person always draws an Oracle reading's cards.
  await expect(page.getByText("Who picks the cards?")).toHaveCount(0);
  await expect(page.getByTestId("ask-oracle-note")).toContainText("Oracle readings go only to readers who read oracle cards.");
  expect(dan.id).not.toBe(mei.id);
});

test("an own oracle deck's log read by AI: saved, paid and written from the person's own words", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-oracle-ai"));
  await page.goto("/own/new");
  await page.getByTestId("log-way").getByRole("radio", { name: "Oracle", exact: true }).click();
  const form = page.getByTestId("oracle-log");
  await form.getByRole("radio", { name: "2 cards" }).click();
  await form.getByLabel("Card 1", { exact: true }).fill("Tide");
  await form.getByLabel("Card 2", { exact: true }).fill("Lantern");
  await form.getByText("AI reading", { exact: false }).first().click();
  await form.getByRole("button", { name: /^Save and pay/ }).click();

  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  const cards = page.getByTestId("paid-own-oracle");
  await expect(cards).toContainText("Tide");
  await expect(cards).toContainText("Lantern");
});
