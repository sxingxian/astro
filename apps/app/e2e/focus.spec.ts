import { expect } from "@playwright/test";
import { openPicked, pickCard, signUpVerified, test, uniqueEmail } from "./helpers";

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
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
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
  await expect(page.getByRole("button", { name: "Open your reading" })).toBeVisible();
  await expect(page.getByTestId("focus-chips")).toHaveCount(0);
});

// Owner, 26 Dec: "cluttered", and nothing showed that the four words could be tapped.
test("the focus choices look like buttons, stand clear of the words around them, and the card count shows once", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("focuslook"));
  for (const [width, height] of [[320, 640], [412, 870], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/draw/three");
    const chips = page.getByTestId("focus-chips").getByRole("button");
    await expect(chips).toHaveCount(4);
    for (const chip of await chips.all()) {
      await expect(chip).toHaveCSS("border-top-style", "solid");
      const box = (await chip.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect((await page.locator(".pick-label").first().boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height + 8);
    }
    const rows = await chips.evaluateAll((all) => new Set(all.map((c) => Math.round(c.getBoundingClientRect().top))).size);
    expect(rows).toBe(1); // a second row would push the places into the fan
    await expect(page.locator(".pick").getByText(/22 cards/)).toHaveCount(1);
  }
});
