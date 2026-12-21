import { expect } from "@playwright/test";
import { seedPaidSetup, signUpVerified, test, uniqueEmail } from "./helpers";

// Professional reader plan, Part 2 (boards 7 and 9): the question coach on Ask, and the rules page it links to.

test("Ask suggests an open question, never blocks, and links to How Astro reads", async ({ page }) => {
  await seedPaidSetup();
  await signUpVerified(page, uniqueEmail("coach"));
  await page.goto("/ask");
  const box = page.getByLabel("Your question");
  await box.fill("What should I focus on this month?");
  await expect(page.getByTestId("question-coach")).toHaveCount(0);

  await box.fill("Will he come back to me?");
  const coach = page.getByTestId("question-coach");
  await expect(coach).toContainText("Questions about what someone else thinks or will do");
  await expect(coach).toContainText("What do I need to understand about this relationship?");
  // Keeping your own words still lets you pay.
  await expect(page.getByRole("button", { name: /^Pay .* and pick cards$/ })).toBeEnabled();
  await coach.getByRole("button", { name: "Use this" }).click();
  await expect(box).toHaveValue("What do I need to understand about this relationship?");
  await expect(coach).toHaveCount(0);

  await page.getByRole("link", { name: "How Astro reads" }).first().click();
  await expect(page).toHaveURL(/\/how-we-read$/);
  await expect(page.getByRole("heading", { name: "Cards for reflection, not fortune-telling" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "About you." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Find real help" })).toHaveAttribute("href", "https://findahelpline.com");
});

test("How Astro reads opens for guests, in Chinese too", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/how-we-read");
  await expect(page.getByRole("heading", { name: "Cards for reflection, not fortune-telling" })).toBeVisible();
  await page.goto("/how-we-read?lang=zh");
  await expect(page.getByRole("heading", { name: "用牌来反思，而不是算命" })).toBeVisible();
});
