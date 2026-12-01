import { expect, type Page } from "@playwright/test";
import { pickCard, problems, seedPaidSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// "Challenge this reading" (Plan 5 Part 3, mockups B1, B2), against the local stack's stand-in Stripe and AI.

test.setTimeout(120_000);
test.beforeEach(async () => {
  await seedPaidSetup();
  await sql`insert into app_setting (key, value) values ('challenge_mode', '"free"'::jsonb) on conflict (key) do update set value = excluded.value`;
});

/** Pays on the stand-in Stripe for a three-pair AI reading, picks the cards and waits for it to be ready. */
async function readyReading(page: Page) {
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What should I focus on this month?");
  await page.getByRole("radio", { name: /Three pairs/ }).click();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  for (const n of [2, 9, 17]) await pickCard(page, n, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 44]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
}

test("a free challenge is written under the reading, once", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("challenge"));
  await readyReading(page);
  const box = page.getByRole("region", { name: "See it another way" });
  await expect(box).toContainText("The strongest other way to read the same cards.");
  await box.getByRole("button", { name: "Challenge this reading" }).click();
  const another = page.getByRole("region", { name: "Another way to read these cards" });
  await expect(another).toBeVisible({ timeout: 60_000 });
  await expect(another).toContainText("Written by AI, checked by two others");
  await expect(page.getByRole("button", { name: "Challenge this reading" })).toHaveCount(0);

  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await expect(another).toBeVisible();
    expect(await problems(page, width)).toEqual([]);
  }
});

test("nothing is offered when the portal turns challenges off", async ({ page }) => {
  await sql`update app_setting set value = '"off"'::jsonb where key = 'challenge_mode'`;
  await signUpVerified(page, uniqueEmail("challenge-off"));
  await readyReading(page);
  await expect(page.getByRole("region", { name: "See it another way" })).toHaveCount(0);
});
