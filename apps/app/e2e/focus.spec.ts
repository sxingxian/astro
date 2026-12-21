import { expect } from "@playwright/test";
import { pickCard, signUpVerified, test, uniqueEmail } from "./helpers";

// Professional reader plan, Part 3 (board 1): members choose today's focus before drawing; guests see no chips.

test("a member picks a focus, changes their mind, and the reading is framed for it", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("focus"));
  await page.goto("/draw/one");
  const chips = page.getByTestId("focus-chips");
  await expect(chips.getByRole("button", { name: "Work" })).toHaveAttribute("aria-pressed", "false");
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/draw/focus") && r.ok());
  await chips.getByRole("button", { name: "Love" }).click();
  await saved;
  const changed = page.waitForResponse((r) => r.url().endsWith("/api/draw/focus") && r.ok());
  await chips.getByRole("button", { name: "Work" }).click();
  await changed;
  await expect(chips.getByRole("button", { name: "Work" })).toHaveAttribute("aria-pressed", "true");
  await expect(chips.getByRole("button", { name: "Love" })).toHaveAttribute("aria-pressed", "false");
  // Kept if the page is opened again before turning.
  await page.reload();
  await expect(page.getByTestId("focus-chips").getByRole("button", { name: "Work" })).toHaveAttribute("aria-pressed", "true");

  await pickCard(page, 6, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Skip" }).first().click().catch(() => {});
  await expect(page.getByTestId("reading-focus").first()).toHaveText("For your work");
  await expect(page.getByTestId("take-away")).toContainText("Think of your work as you answer.");

  // Part 4: the card's traditional details, folded away until opened.
  const details = page.getByTestId("card-details");
  await expect(details.getByText("Element", { exact: true })).toBeHidden();
  await details.getByText("Card details").click();
  await expect(details.getByText("Element", { exact: true })).toBeVisible();
  await expect(details).toContainText(/Fire|Water|Air|Earth/);
  await expect(details).toContainText("By tradition (Golden Dawn)");
});

test("guests draw with no focus chips", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/draw/one");
  await expect(page.getByRole("button", { name: "Turn the card" })).toBeVisible();
  await expect(page.getByTestId("focus-chips")).toHaveCount(0);
});
