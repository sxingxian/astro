import { expect } from "@playwright/test";
import { openPicked, pickCard, signUpVerified, sql, test, uniqueEmail } from "./helpers";

test("a member's reading lands in the journal with its note", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("journal"));
  await page.goto("/draw/one");
  await pickCard(page, 40, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\//);
  await expect(page.getByTestId("meaning-summary")).toBeVisible();
  const name = (await page.getByRole("heading", { level: 1 }).textContent()) ?? "";

  await page.getByLabel("Your note").fill("Felt calmer after the walk.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved.")).toBeVisible();

  await page.goto("/journal");
  const row = page.getByRole("link", { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Note: Felt calmer after the walk.");
});

test("Patterns waits for a few readings before drawing conclusions", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("patterns"));
  await page.goto("/draw/one");
  await pickCard(page, 7, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\//);
  await page.goto("/journal");
  await page.getByRole("navigation", { name: "Journal view" }).getByRole("link", { name: "Patterns" }).click();
  await expect(page).toHaveURL(/\/journal\/patterns/);
  await expect(page.getByText("Patterns appear after a few readings.")).toHaveCount(1);
  await expect(page.getByText("1 reading", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/range=all/);
});

test("the Journal is a calendar: tap a day, see the whole month, go back a month and return to the same day", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("calendar"));
  await page.goto("/draw/one");
  await pickCard(page, 12, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\//);
  // The same reading moved to an earlier month (its own day), as if drawn then; today stays empty.
  const id = page.url().split("/").pop()!;
  await sql`update draw_session set local_day = '2026-03-09', completed_at = '2026-03-09T04:00:00Z' where id = ${id}`;

  await page.goto("/journal");
  await expect(page.getByText(/^Nothing here in /)).toBeVisible();
  await page.getByRole("link", { name: "Go to Mar 2026" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Journal, Mar 2026" })).toBeVisible();
  const day = page.getByRole("button", { name: "09 Mar 2026, 1 reading" });
  await expect(day).toHaveAttribute("aria-pressed", "false"); // the whole month is listed first
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("region", { name: "09 Mar 2026" }).getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/reading/${id}$`));
  await page.goBack();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  // Forward again leads to this month.
  await page.getByRole("link", { name: /^Go to / }).click();
  await expect(page).toHaveURL(/\/journal$/);
});
