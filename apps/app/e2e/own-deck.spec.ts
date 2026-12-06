import { expect, type Page } from "@playwright/test";
import { problems, seedPaidSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Plan 5 Part 1: logging a draw from your own deck, reading it free, and paying for an AI reading of it.

test.setTimeout(120_000);
test.beforeEach(async () => {
  await seedPaidSetup();
});

async function pick(page: Page, slot: RegExp, query: string, card: string, reversed = false) {
  await page.getByRole("button", { name: slot }).click();
  const d = page.getByRole("dialog", { name: "Which card did you draw?" });
  await d.getByLabel("Search cards").fill(query);
  await d.getByRole("button", { name: card, exact: true }).click();
  if (reversed) await d.getByRole("radio", { name: "Reversed" }).click();
  await d.getByRole("button", { name: "Use this card" }).click();
  await expect(d).toBeHidden();
}

/** Logs a three-pair draw from the Journal and lands on the saved draw. Returns its id. */
async function logThreePairs(page: Page, question = "What should I focus on as the year ends?") {
  await page.goto("/journal");
  await page.getByRole("link", { name: "Log a draw from my own deck" }).click();
  await expect(page).toHaveURL(/\/own\/new$/);
  await page.getByRole("radio", { name: "Three pairs" }).click();
  await pick(page, /Past: choose the Major/, "chariot", "The Chariot");
  await pick(page, /Present: choose the Major/, "hermit", "The Hermit");
  await pick(page, /Future: choose the Major/, "strength", "Strength", true);
  await pick(page, /Past: choose the Minor/, "eight wands", "Eight of Wands");
  await pick(page, /Present: choose the Minor/, "four swords", "Four of Swords");
  await pick(page, /Future: choose the Minor/, "queen cups", "Queen of Cups");
  await page.getByLabel("Your question").fill(question);
  await page.getByRole("button", { name: "Save to my Journal" }).click();
  await expect(page).toHaveURL(/\/own\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

test("logs a three-pair draw from the Journal and reads it free", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own"));
  await page.goto("/own/new");
  await page.getByRole("radio", { name: "Three pairs" }).click();
  // Major spaces offer only Majors; a card already used can't be chosen again.
  await page.getByRole("button", { name: /Past: choose the Major/ }).click();
  const d = page.getByRole("dialog", { name: "Which card did you draw?" });
  await expect(d.getByRole("tab", { name: "Cups" })).toHaveCount(0);
  await d.getByRole("button", { name: "Close" }).click();
  await pick(page, /Past: choose the Major/, "chariot", "The Chariot");
  await page.getByRole("button", { name: /Present: choose the Major/ }).click();
  await d.getByLabel("Search cards").fill("chariot");
  await expect(d.getByRole("button", { name: "The Chariot", exact: true })).toBeDisabled();
  await d.getByRole("button", { name: "Close" }).click();
  // Minor spaces offer only Minors.
  await page.getByRole("button", { name: /Past: choose the Minor/ }).click();
  await expect(d.getByRole("tab", { name: "Major Arcana" })).toHaveCount(0);
  await d.getByRole("button", { name: "Close" }).click();
  await logThreePairs(page);
  await expect(page.getByText("From my own deck")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What should I focus on as the year ends?");
  await expect(page.getByText("The Chariot", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Drawn from your own deck, so Astro can't check the shuffle.")).toBeVisible();
  await expect(page.getByRole("link", { name: /check this shuffle/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Ask AI/ })).toBeVisible();
});

test("doesn't use the free daily draw", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-daily"));
  await logThreePairs(page);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: "Draw three pairs" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Draw today's card" })).toBeVisible();
});

test("asks AI about an own-deck draw and pays with the stand-in Stripe", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-ai"));
  const id = await logThreePairs(page);
  await page.getByRole("link", { name: /^Ask AI/ }).click();
  await expect(page).toHaveURL(new RegExp(`/own/${id}/ask$`));
  await expect(page.getByLabel("Your question")).toHaveValue("What should I focus on as the year ends?");
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("From your own deck")).toBeVisible();
  await expect(page.getByRole("link", { name: "Verify the shuffle" })).toHaveCount(0);
  await page.goto(`/own/${id}`);
  await expect(page.getByRole("link", { name: /What should I focus on as the year ends\?/ })).toBeVisible();
});

test("chooses AI on the Log a draw form, with no question, and gets a general reading (7 Dec)", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-who"));
  await page.goto("/own/new");
  await expect(page.getByRole("radio", { name: /I'll read it myself/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "Save to my Journal" })).toBeVisible();
  await pick(page, /choose the card/, "star", "The Star");
  await page.getByText("Ask AI to read it", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /Ask AI to read it/ })).toBeChecked();
  await expect(page.getByText("Leave it blank for a general reading of your spread, or ask about one thing to focus it.")).toBeVisible();
  await page.getByRole("button", { name: /^Save and pay / }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: "General reading" })).toBeVisible({ timeout: 60_000 });
  await page.goto("/journal");
  await expect(page.getByRole("link", { name: /Own deck · AI reading · One card/ })).toBeVisible();
});

test("the AI choice says Coming soon when AI readings aren't on sale", async ({ page }) => {
  await seedPaidSetup({ onSale: false });
  try {
    await signUpVerified(page, uniqueEmail("own-soon"));
    await page.goto("/own/new");
    const ai = page.getByRole("radio", { name: /Ask AI to read it/ });
    await expect(ai).toBeDisabled();
    await expect(page.getByText("Coming soon")).toBeVisible();
    await expect(page.getByText("AI readings of your own draws aren't open yet.")).toBeVisible();
  } finally {
    await seedPaidSetup();
  }
});

test("deletes a draw with no reading; can't delete one with a reading", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-del"));
  const id = await logThreePairs(page);
  await page.getByRole("button", { name: "Delete this draw" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/);
  const kept = await logThreePairs(page);
  const [u] = await sql<{ user_id: string }[]>`select user_id from draw_session where id = ${kept}`;
  await sql`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
    values (${u!.user_id}, 'ai', 'three', 'q', 'sgd', 700, 'ready', 'Asia/Singapore', current_date, ${kept})`;
  await page.reload();
  await expect(page.getByRole("button", { name: "Delete this draw" })).toHaveCount(0);
  await expect(page.getByText("This draw has an AI reading, so it stays in your Journal.")).toBeVisible();
  // The reading page and its shuffle check send an own-deck draw back to its own page.
  await page.goto(`/reading/${kept}/verify`);
  await expect(page).toHaveURL(new RegExp(`/own/${kept}$`));
  expect(id).not.toBe(kept);
});

test("layout rules at 360 and 1280", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("own-layout"));
  const id = await logThreePairs(page);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/own/new", `/own/${id}`, `/own/${id}/ask`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await problems(page, width), `${path} at ${width}`).toEqual([]);
    }
  }
});
