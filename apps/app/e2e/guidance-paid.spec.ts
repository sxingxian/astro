import { expect, type Page } from "@playwright/test";
import { pickCard, readerAccount, seedPaidSetup, seedReaderSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Guidance card, Part B (spec 2026-12-09 §6.4, boards G5, G6, G14): paid readings, against the local stack's
// stand-in Stripe and AI gateway.

test.setTimeout(180_000);
test.beforeEach(async () => {
  await seedPaidSetup();
  await seedReaderSetup();
  await sql`insert into app_setting (key, value) values ('guidance_cards', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});
test.afterEach(async () => {
  await sql`delete from app_setting where key = 'guidance_cards'`;
});

/** Draws the guidance card on its own page and goes on. */
async function drawGuidance(page: Page, next: string) {
  await expect(page.getByRole("heading", { name: "Draw your guidance card" })).toBeVisible({ timeout: 30_000 });
  await pickCard(page, 11, 52);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await page.getByRole("link", { name: next }).click();
}

test("AI reading with an Advice card: chosen on Ask, drawn after the tarot, shown after the cards", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("paid-guidance"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("How do I handle the change at work?");
  await page.getByRole("radio", { name: /Three pairs/ }).click();
  // Read with: Tarot + Oracle adds the guidance card (spec 2026-12-20 §4).
  const readWith = page.getByRole("radiogroup", { name: "Read with" });
  await expect(readWith.getByRole("radio", { name: "Tarot", exact: true })).toHaveAttribute("aria-checked", "true");
  await readWith.getByRole("radio", { name: "Tarot + Oracle" }).click();
  const roles = page.getByRole("radiogroup", { name: "Guidance card role" });
  await expect(roles.getByRole("radio")).toHaveCount(3);
  await expect(roles.getByRole("radio", { name: "Advice" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("An Advice card, drawn after your tarot. You draw it yourself.")).toBeVisible();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();

  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  for (const n of [2, 9, 17]) await pickCard(page, n, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 44]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await drawGuidance(page, "See your reading");

  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  const block = page.getByTestId("guidance");
  await expect(block.getByText("Advice · Guidance card")).toBeVisible();
  // Placed after the tarot cards.
  const cardsY = (await page.locator(".card-face").first().boundingBox())!.y;
  expect((await block.boundingBox())!.y).toBeGreaterThan(cardsY);

  // Remembered for the next Ask.
  await page.goto("/ask");
  await expect(page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" })).toHaveAttribute("aria-checked", "true");
});

test("a real reader who reads oracle cards: the person draws it last, the reader chooses Theme before sending", async ({ page, browser }) => {
  const mei = await readerAccount(browser, "Mei");
  const dan = await readerAccount(browser, "Daniel");
  await sql`update reader_profile set reads_oracle = true where user_id = ${mei.id}`;
  await signUpVerified(page, uniqueEmail("paid-guidance-reader"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("Should I move cities?");
  await page.getByText("A real reader", { exact: true }).click();
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  // Any reader and tarot-only readers can't add one; the oracle reader carries the tag.
  await expect(page.getByText("Any reader reads tarot only.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /^Daniel/ }).click();
  await expect(page.getByText("Daniel reads tarot only.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Mei/ }).getByText("Reads oracle cards")).toBeVisible();
  await page.getByRole("button", { name: /^Mei/ }).click();
  await expect(page.getByText("Mei decides whether it's the theme or the advice. You draw the card yourself, after your tarot cards.")).toBeVisible();
  const count = page.getByRole("radiogroup", { name: "How many guidance cards" });
  await expect(count.getByRole("radio", { name: "One card" })).toHaveAttribute("aria-checked", "true");
  await count.getByRole("radio", { name: "Two cards" }).click();
  await expect(page.getByText("One is the theme and one is the advice. You draw both; Mei reads them.")).toBeVisible();
  await count.getByRole("radio", { name: "One card" }).click();
  await page.getByText("I'll pick", { exact: true }).click();
  await page.getByRole("radiogroup", { name: "Spread" }).getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("button", { name: /^Pay .+ and pick cards$/ }).click();

  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  const id = page.url().split("/").at(-2)!;
  await pickCard(page, 12, 78);
  await page.getByRole("button", { name: /Turn the card|Turn your card/ }).click();
  await drawGuidance(page, "See your request");
  await expect(page.getByText("Your reader will read this as the theme or the advice.")).toBeVisible();

  await mei.page.goto("/desk");
  await mei.page.getByRole("button", { name: "Accept" }).click();
  await expect(mei.page).toHaveURL(new RegExp(`/desk/${id}$`));
  const desk = mei.page.getByTestId("desk-guidance");
  await expect(desk).toBeVisible();
  await mei.page.locator("#p0").fill("The card you drew sets the tone: take it slowly.");
  await mei.page.getByLabel("Closing line").fill("What can wait a month?");
  const check = mei.page.getByRole("checkbox", { name: "Check with AI" });
  if (await check.isChecked()) await check.uncheck();
  const send = mei.page.getByRole("button", { name: "Send reading" });
  await expect(send).toBeDisabled();
  await expect(mei.page.getByText("Choose whether the guidance card is the theme or the advice.")).toBeVisible();
  await desk.getByRole("radio", { name: "Theme" }).click();
  await expect(desk.getByText(/^Theme: .+ sees it before the tarot cards/)).toBeVisible();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(mei.page).toHaveURL(/\/desk$/, { timeout: 15_000 });

  await page.reload();
  await expect(page.getByText("The card you drew sets the tone: take it slowly.")).toBeVisible({ timeout: 30_000 });
  const block = page.getByTestId("guidance");
  await expect(block.getByText("Theme · Guidance card")).toBeVisible();
  // A Theme card sits before the tarot cards.
  expect((await block.boundingBox())!.y).toBeLessThan((await page.locator(".card-face").first().boundingBox())!.y);
  const [g] = await sql<{ role: string }[]>`select role from guidance_card where paid_reading_id = ${id}`;
  expect(g?.role).toBe("theme");
  await mei.context.close();
  await dan.context.close();
});

test("AI reading with Both: the Theme card before the tarot, the Advice card after, both on the reading", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("paid-both"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What should I focus on this week?");
  await page.getByRole("radiogroup", { name: "Spread" }).getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  await page.getByRole("radiogroup", { name: "Guidance card role" }).getByRole("radio", { name: "Both" }).click();
  await expect(page.getByText("A Theme card before your tarot and an Advice card after it. You draw both yourself.")).toBeVisible();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();

  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  await expect(page.getByText("Theme · Guidance card")).toBeVisible({ timeout: 30_000 });
  await drawGuidance(page, "Draw your tarot cards");
  await expect(page).toHaveURL(/\/pick$/, { timeout: 30_000 });
  await pickCard(page, 4, 78);
  await page.getByRole("button", { name: /Turn the card|Turn your card/ }).click();
  // The Advice card comes from the same 52; the Theme card's place can't be picked again.
  await expect(page.getByText("Advice · Guidance card")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Card 11 of 52" })).toHaveAttribute("aria-disabled", "true");
  await pickCard(page, 20, 52);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await page.getByRole("link", { name: "See your reading" }).click();

  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  const blocks = page.getByTestId("guidance");
  await expect(blocks).toHaveCount(2);
  await expect(blocks.first()).toContainText("Theme · Guidance card");
  await expect(blocks.last()).toContainText("Advice · Guidance card");
  await blocks.last().getByRole("button", { name: "Read both messages" }).click();
  await expect(page.getByRole("dialog", { name: "Your guidance cards" })).toBeVisible();
});
