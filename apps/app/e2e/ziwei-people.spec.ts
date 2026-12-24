import { expect, type Page } from "@playwright/test";
import { problems, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Zi Wei Part 6: a chart kept for someone else, from the Chart tab's button to deleting it again.
const setOn = (on: boolean) => sql`insert into app_setting (key, value) values ('ziwei_enabled', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

test.afterAll(() => setOn(false));

/** The birth form: 14 May 1990, a two-hour period, Singapore, calculated as the first option. */
async function fillBirth(page: Page) {
  await page.getByRole("button", { name: "Date of birth: Choose a date" }).click();
  const sheet = page.getByRole("dialog", { name: "Date of birth" });
  await sheet.getByRole("group", { name: "Year" }).getByRole("button", { name: "1990", exact: true }).click();
  await sheet.getByRole("group", { name: "Month" }).getByRole("button", { name: "May", exact: true }).click();
  await sheet.getByRole("button", { name: "Monday, 14 May 1990" }).click();
  await page.getByRole("radiogroup", { name: "Time of birth" }).getByRole("radio").last().click();
  await page.getByRole("textbox", { name: "Place of birth" }).fill("Singapore");
  await page.getByRole("button", { name: /^Singapore/ }).first().click();
  await page.getByRole("radiogroup", { name: "Calculate as" }).getByRole("radio").first().click();
}

test("Charts you keep: add someone, open their chart, delete it", async ({ page }) => {
  await setOn(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("keptchart"));
  await page.goto("/chart");
  // The section shows once the person's own chart is saved.
  await fillBirth(page);
  await page.locator("form button[type=submit]").click();
  // This month's reading stands by the chart until a palace is tapped, and comes back with its own words.
  const month = page.getByRole("heading", { level: 2, name: /^Your month: / });
  await expect(month).toBeVisible();
  for (const width of [1280, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await problems(page, width)).toEqual([]);
  }
  await page.getByRole("button", { name: "Travel palace" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Travel" })).toBeVisible();
  await expect(month).toBeHidden();
  await page.getByRole("button", { name: /^Your month: / }).click();
  await expect(month).toBeVisible();
  await page.getByRole("link", { name: "Add someone" }).click();
  await expect(page).toHaveURL(/\/chart\/people\/new$/);
  await expect(page.getByRole("heading", { level: 1, name: "Add someone's chart" })).toBeVisible();

  await page.getByLabel("Name or nickname").fill("Jamie");
  await page.getByLabel("Who are they to you?").selectOption("friend");
  await fillBirth(page);

  // Nothing is saved without the permission tick.
  await page.getByRole("button", { name: "Save their chart" }).click();
  await expect(page.getByRole("alert")).toHaveText("Tick the box to confirm you have their permission.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save their chart" }).click();

  await expect(page).toHaveURL(/\/chart\/people\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Jamie's chart" })).toBeVisible();

  await page.getByRole("button", { name: "Delete this chart" }).click();
  await page.getByRole("alertdialog").getByRole("button").first().click();
  await expect(page).toHaveURL(/\/chart$/);
  await expect(page.getByRole("link", { name: "Add someone" })).toBeVisible();
  await expect(page.getByText("Jamie")).toHaveCount(0);
});
