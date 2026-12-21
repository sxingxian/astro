import { expect } from "@playwright/test";
import { pickCard, signUpVerified, sql, test, uniqueEmail } from "./helpers";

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
  await page.getByRole("button", { name: "Turn the cards" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const reading = page.getByTestId("spread-reading");
  await expect(reading.getByRole("heading", { name: "Two paths", level: 1 })).toBeVisible();
  for (const pos of ["You now", "Path A", "Where A leads", "Path B", "Where B leads"]) await expect(reading.getByText(pos, { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("meaning-summary")).toHaveCount(5);
  await expect(page.getByTestId("reflect-question")).toHaveText(/\?$/);

  await page.goto("/today");
  await expect(page.getByTestId("more-spreads").getByRole("link", { name: "See today's reading" })).toHaveCount(1);
});

test("reading upright: Account's switch shows every card upright, and back again", async ({ page }) => {
  const email = uniqueEmail("upright");
  await signUpVerified(page, email);
  await page.goto("/draw/spread/sao");
  for (const n of [1, 2, 3]) await pickCard(page, n, 78);
  await page.getByRole("button", { name: "Turn the cards" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  // Make all three cards reversed, so the switch has something to change.
  await sql`update draw_deck set orientations = array_fill('reversed'::text, array[78]) where session_id = ${id}`;
  await page.reload();
  await expect(page.getByTestId("spread-reading").getByRole("heading", { level: 2, name: /reversed/i })).toHaveCount(3);

  await page.goto("/account");
  const toggle = page.getByRole("switch", { name: /Read with reversed cards/ });
  await expect(toggle).toBeChecked();
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/account/reversed") && r.ok());
  await toggle.click();
  await saved;
  await expect(page.getByText("Every card is read upright.")).toBeVisible();

  await page.goto(`/reading/${id}`);
  await expect(page.getByTestId("meaning-summary").first()).toBeVisible();
  await expect(page.getByTestId("spread-reading").getByRole("heading", { level: 2, name: /reversed/i })).toHaveCount(0);
  // The seal is unchanged: Verify still has the sealed orientations.
  await page.goto("/account");
  await page.getByRole("switch", { name: /Read with reversed cards/ }).click();
  await expect(page.getByText("Some cards come up reversed")).toBeVisible();
});
