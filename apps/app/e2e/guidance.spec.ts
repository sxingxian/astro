import { oracleName } from "@astro/cards";
import { expect } from "@playwright/test";
import { pickCard, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Guidance card, Part A (spec 2026-12-09, boards G1–G3, G7, G8, G10): the Today choice, the order of the draw, the
// reading, Journal, Verify and a typed card from the person's own oracle deck.
const offer = (on: boolean) => sql`insert into app_setting (key, value) values ('guidance_cards', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

test.afterEach(async () => {
  await sql`delete from app_setting where key = 'guidance_cards'`;
});

test("Theme: the guidance card is drawn first, then today's card; both show on the reading, in Journal and in Verify", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("guidance"));
  await page.goto("/today");
  await expect(page.getByTestId("guidance-choice")).toHaveCount(0); // not offered yet

  await offer(true);
  await page.goto("/today");
  // Three ways to read (spec 2026-12-20): Tarot + Oracle brings the role row.
  await expect(page.getByTestId("guidance-choice")).toHaveCount(0);
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  const choice = page.getByRole("radiogroup", { name: "Guidance card role" });
  await expect(choice.getByRole("radio", { name: "Advice" })).toHaveAttribute("aria-checked", "true");
  await expect(choice.getByRole("radio")).toHaveCount(2);
  await choice.getByRole("radio", { name: "Theme" }).click();
  await expect(page.getByText("Theme: you draw it first.")).toBeVisible();
  await expect(page.getByText("One card from the full deck of 78 + a guidance card")).toBeVisible();
  await page.getByRole("button", { name: "What's this?" }).click();
  await expect(page.getByRole("dialog", { name: "What's a guidance card?" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Reloads keep the choice (saved on the account).
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Guidance card role" }).getByRole("radio", { name: "Theme" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: "Draw today's card" }).click();
  await expect(page).toHaveURL(/\/guidance\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Draw your guidance card" })).toBeVisible();
  await expect(page.locator(".fan-card .oracle-back").first()).toBeAttached();
  await pickCard(page, 7, 52);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page.getByText("Theme · Guidance card")).toBeVisible();
  // The label shows before the turn too, so wait for the turned card's link before reading its name.
  await expect(page.getByRole("link", { name: "Draw your tarot cards" })).toBeVisible();
  const turned = (await page.locator("h1").innerText()).trim();
  await page.getByRole("link", { name: "Draw your tarot cards" }).click();

  await expect(page).toHaveURL(/\/draw\/one$/);
  await pickCard(page, 3, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  const block = page.getByTestId("guidance");
  await expect(block).toContainText("Theme · Guidance card");
  await expect(block).toContainText(turned);
  await block.getByRole("button", { name: "Read the full message" }).click();
  await expect(page.getByRole("dialog", { name: turned })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/journal");
  await expect(page.getByTestId("guidance-chip").first()).toHaveText(`Theme · ${turned}`);

  await page.goto(`/reading/${id}/verify`);
  await expect(page.getByTestId("verify-guidance")).toContainText("Guidance card · Astro Oracle · 52 cards");
  expect(oracleName("oracle-patience")).toBe("Patience");
});

test("Advice: today's card first, then the guidance card; leaving early keeps it waiting on the reading", async ({ page }) => {
  await offer(true);
  await signUpVerified(page, uniqueEmail("advice"));
  await page.goto("/today");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  await expect(page.getByRole("radiogroup", { name: "Guidance card role" })).toBeVisible();
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await pickCard(page, 5, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/guidance\//);
  const sid = page.url().split("/").pop()!;

  // Leave without drawing it: the reading offers it again.
  await page.goto(`/reading/${sid}`);
  await expect(page.getByTestId("guidance")).toContainText("Your guidance card is waiting.");
  await page.getByRole("link", { name: "Draw your guidance card" }).click();
  await pickCard(page, 40, 52);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page.getByText("Advice · Guidance card")).toBeVisible();
  await page.getByRole("link", { name: "See your reading" }).click();
  await expect(page.getByTestId("guidance")).toContainText("Advice · Guidance card");
});

test("a logged draw keeps a card from the person's own oracle deck in their words", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-oracle"));
  await page.goto("/own/new");
  await expect(page.getByTestId("log-guidance")).toHaveCount(0); // Tarot: no guidance card
  await page.getByTestId("log-way").getByRole("radio", { name: "Tarot + Oracle" }).click();
  const row = page.getByTestId("log-guidance");
  // Switched off: only None and the person's own deck.
  await expect(row.getByRole("radiogroup").first().getByRole("radio")).toHaveCount(2);
  await page.getByRole("button", { name: /choose the card/ }).click();
  const d = page.getByRole("dialog", { name: "Which card did you draw?" });
  await d.getByLabel("Search cards").fill("star");
  await d.getByRole("button", { name: "The Star", exact: true }).click();
  await d.getByRole("button", { name: "Use this card" }).click();
  await expect(d).toBeHidden();
  await row.getByRole("radio", { name: "My oracle deck" }).click();
  await page.getByLabel("Deck optional").fill("My moon oracle");
  await page.getByLabel("Card", { exact: true }).fill("Slow Water");
  await page.getByLabel("Its message, in your words optional").fill("Let it settle.");
  await page.getByRole("button", { name: "Save to my Journal" }).click();
  await expect(page).toHaveURL(/\/own\/[0-9a-f-]{36}$/);
  const block = page.getByTestId("guidance");
  await expect(block).toContainText("Slow Water");
  await expect(block).toContainText("From your own oracle deck · My moon oracle");
  await expect(block).toContainText("Let it settle.");
});

test("Tarot after opening a Theme draw: continuing goes straight to the tarot, with no guidance card (reported 20 Dec)", async ({ page }) => {
  await offer(true);
  await signUpVerified(page, uniqueEmail("guidance-none"));
  await page.goto("/today");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  const choice = page.getByRole("radiogroup", { name: "Guidance card role" });
  await choice.getByRole("radio", { name: "Theme" }).click();
  await expect(page.getByText("Theme: you draw it first.")).toBeVisible();
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await expect(page.getByRole("heading", { name: "Draw your guidance card" })).toBeVisible();

  // Back to Today without picking anything, and switch to Tarot (the old None).
  await page.goto("/today");
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "Guidance card role" })).toHaveCount(0);
  await expect(page.getByText("Tarot readings: one card and one Three pairs a day.", { exact: false })).toBeVisible();
  await expect(page.getByText("keeps its guidance card", { exact: false })).toHaveCount(0);
  await page.getByRole("link", { name: "Continue your reading" }).first().click();
  await expect(page).toHaveURL(/\/draw\/one$/);
  await pickCard(page, 3, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("guidance")).toHaveCount(0);
});
