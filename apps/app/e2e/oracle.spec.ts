import { expect } from "@playwright/test";
import { pickCard, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Three ways to read, Part A (spec 2026-12-20, boards W1–W4, W7, W8): the switch on Today, an Oracle card of the day,
// Oracle three, Journal, Verify, and a draw logged from the person's own oracle deck.
const offer = (on: boolean) => sql`insert into app_setting (key, value) values ('oracle_readings', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

test.afterEach(async () => {
  await sql`delete from app_setting where key = 'oracle_readings'`;
});

test("Oracle: the card of the day and Oracle three, then Journal and Verify", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("oracle"));
  await page.goto("/today");
  await expect(page.getByTestId("read-mode")).toHaveCount(0); // nothing offered beyond tarot yet

  await offer(true);
  await page.goto("/today");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Oracle", exact: true }).click();
  const draws = page.getByTestId("oracle-draws");
  await expect(draws.getByRole("link", { name: "Draw your oracle card" })).toHaveAttribute("href", "/draw/oracle-one");
  await expect(draws.getByRole("link", { name: "Draw three oracle cards" })).toHaveAttribute("href", "/draw/oracle-three");
  // Kept for next time.
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Oracle", exact: true })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: "Draw your oracle card" }).click();
  await expect(page).toHaveURL(/\/draw\/oracle-one$/);
  await expect(page.locator(".fan-card .oracle-back").first()).toBeAttached();
  await pickCard(page, 9, 52);
  await page.getByRole("button", { name: "Turn your card" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const one = page.url().split("/").pop()!;
  await expect(page.getByTestId("oracle-reading")).toContainText("Try today");

  await page.goto("/today");
  await page.getByRole("link", { name: "Draw three oracle cards" }).click();
  await expect(page).toHaveURL(/\/draw\/oracle-three$/);
  for (const n of [3, 20, 41]) await pickCard(page, n, 52);
  await page.getByRole("button", { name: "Turn the three cards" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const reading = page.getByTestId("oracle-reading");
  await expect(reading.getByRole("heading", { name: "Keep, release, embrace" })).toBeVisible();
  for (const pos of ["Keep", "Release", "Embrace"]) await expect(reading).toContainText(pos);

  // Once a day each: Today now opens them.
  await page.goto("/today");
  await expect(page.getByTestId("oracle-draws").getByRole("link", { name: "See today's reading" })).toHaveCount(2);

  await page.goto("/journal?filter=oracle");
  await expect(page.getByText("Oracle three").first()).toBeVisible();
  await page.goto(`/reading/${one}/verify`);
  await expect(page.getByText("Astro Oracle · 52 cards")).toBeVisible();
});

test("a draw from the person's own oracle deck: typed cards and their words", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-oracle-log"));
  await page.goto("/own/new");
  await page.getByTestId("log-way").getByRole("radio", { name: "Oracle", exact: true }).click();
  const form = page.getByTestId("oracle-log");
  await form.getByLabel(/^Your oracle deck/).fill("My moon deck");
  await form.getByRole("radio", { name: "2 cards" }).click();
  await form.getByLabel("Card 1", { exact: true }).fill("The Open Gate");
  await form.getByRole("button", { name: "+ Its message, in your words" }).first().click();
  await form.getByLabel(/^Its message, in your words/).fill("Go through.");
  await form.getByLabel("Card 2", { exact: true }).fill("Still Water");
  await form.getByRole("button", { name: "Save to my Journal" }).click();
  await expect(page).toHaveURL(/\/own\/[0-9a-f-]{36}$/);
  const cards = page.getByTestId("own-oracle-cards");
  await expect(cards).toContainText("The Open Gate");
  await expect(cards).toContainText("Go through.");
  await expect(cards).toContainText("Still Water");
  await expect(page.getByText("From my own oracle deck", { exact: false })).toBeVisible();
});
