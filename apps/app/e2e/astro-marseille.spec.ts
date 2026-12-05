import { cardName, deckNumeral, getCard, mfHasTitle, mfTitleKey } from "@astro/cards";
import { catalogue } from "@astro/copy";
import { marseilleMeaning } from "@astro/meanings/marseille";
import { expect, type Page, type Route } from "@playwright/test";
import { pickCard, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Astro Marseille (spec §8.2–8.4, boards F1, B1–B4): chosen in Account, drawn from 80, read with its line art.
const offer = (on: boolean) => sql`insert into app_setting (key, value) values ('astro_marseille', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

/** "VIII · La Justice": a card's Marseille numeral and title, as the reveal shows them. */
function marseilleLine(id: string): string {
  const title = mfHasTitle(id) ? catalogue[mfTitleKey(id) as keyof typeof catalogue].default : "";
  return [deckNumeral("astro_marseille", getCard(id)), title].filter(Boolean).join(" · ");
}

/** The drawn cards of a reading, as the API gives them to its owner. */
async function drawnCards(page: Page, id: string): Promise<{ cardId: string; orientation: "upright" | "reversed" }[]> {
  const res = await page.request.get(`/api/reading/${id}`);
  const { reading } = (await res.json()) as { reading: { deck: string; decks: { stage: string; cards: { cardId: string; orientation: "upright" | "reversed" }[] }[] } };
  expect(reading.deck).toBe("astro_marseille");
  return reading.decks.flatMap((d) => d.cards);
}

test.afterEach(async () => {
  await sql`delete from app_setting where key = 'astro_marseille'`;
});

test("a member chooses Astro Marseille, draws from 80 cards and reads its line art and meaning", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("marseille"));

  // Not offered: Account shows no deck choice and Today keeps the 78-card wording.
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Your deck/ })).toHaveCount(0);

  await offer(true);
  await page.goto("/account");
  // A row in Preferences shows the current deck and opens the choice in a popup, like the other settings.
  const row = page.getByRole("button", { name: /^Your deck/ });
  await expect(row).toContainText("Astro deck");
  await row.click();
  const popup = page.getByRole("dialog", { name: "Your deck" });
  const choice = popup.getByRole("radiogroup", { name: "Your deck" });
  await expect(choice.getByRole("radio", { name: /Astro deck/ })).toBeChecked();
  await expect(choice.getByText("80 cards · Marseille order · line art")).toBeVisible();
  // The sample card is La Justice in line art.
  await expect(choice.locator('.card-face svg[viewBox="0 0 160 200"]')).toHaveCount(1);
  // By keyboard: the arrow key chooses, and focus stays on the chosen deck while and after it saves.
  await choice.getByRole("radio", { name: /Astro deck/ }).focus();
  await page.keyboard.press("ArrowDown");
  const marseille = choice.getByRole("radio", { name: /Astro Marseille/ });
  await expect(marseille).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toHaveText("Saved. From your next draw: Astro Marseille.");
  await expect(marseille).toBeChecked();
  await expect(marseille).toBeFocused();
  // And by pointer, back and forth.
  await choice.getByText("Astro deck", { exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toHaveText("Saved. From your next draw: Astro deck.");
  await choice.getByText("Astro Marseille", { exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toHaveText("Saved. From your next draw: Astro Marseille.");
  await expect(marseille).toBeChecked();
  // Closing the popup, the row shows what was saved; /account#deck (Today's "Change deck") opens it directly.
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(row).toContainText("Astro Marseille");
  await page.goto("/account#deck");
  await expect(page.getByRole("dialog", { name: "Your deck" })).toBeVisible();

  // Today (B1): the deck tag, the way back to the choice, and the 80-card wording.
  await page.goto("/today");
  await expect(page.getByText("One card from the full deck of 80")).toBeVisible();
  await expect(page.getByRole("link", { name: "Change deck" })).toHaveAttribute("href", "/account#deck");

  // The draw (B2): 80 cards face down.
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await expect(page.getByRole("group", { name: "Shuffled deck, 80 cards face down" })).toBeVisible();
  await pickCard(page, 80, 80);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\//);
  const id = page.url().split("/reading/")[1]!;

  // The reveal (B3): line art, the Marseille numeral and title over Astro's name, and the Marseille meaning.
  const [card] = await drawnCards(page, id);
  const astro = cardName(card!.cardId);
  const face = page.getByRole("img", { name: new RegExp(`${astro}(, reversed)?$`) });
  await expect(face.locator('svg[viewBox="0 0 160 200"]')).toHaveCount(1);
  await expect(page.getByText(marseilleLine(card!.cardId), { exact: true }).first()).toBeVisible();
  const meaning = marseilleMeaning(card!.cardId);
  await expect(page.getByTestId("meaning-summary")).toHaveText((card!.orientation === "reversed" ? meaning.reversed : meaning.upright).summary);

  // Verify: the deck from the reading, the count from the order.
  await page.getByRole("link", { name: "Verify this shuffle" }).click();
  await expect(page.getByText("Astro Marseille · 80 cards")).toBeVisible();
  await expect(page.getByText("Matches ✓")).toHaveCount(1);

  // Three pairs (B2, B4): the trumps step holds 24, and all six cards are drawn in line art.
  await page.goto("/draw/three");
  await expect(page.getByText("Trumps · 24 cards")).toBeVisible();
  for (const n of [1, 12, 24]) await pickCard(page, n, 24);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 56]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await expect(page).toHaveURL(/\/reading\//);
  await expect(page.locator('.card-face svg[viewBox="0 0 160 200"]')).toHaveCount(6);
  await page.getByRole("link", { name: "Verify this shuffle" }).click();
  await expect(page.getByText("Astro Marseille · 80 cards")).toBeVisible();
  await expect(page.getByText("Matches ✓")).toHaveCount(2);

  // Switching back counts from the next draw: today's cards keep their own deck on Today.
  await page.goto("/account#deck");
  await choice.getByText("Astro deck", { exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toHaveText("Saved. From your next draw: Astro deck.");
  await page.goto("/today");
  await expect(page.getByText("One card from the full deck of 80")).toBeVisible();
  await expect(page.getByRole("link", { name: "Change deck" })).toBeVisible();

  // The Journal tags both readings.
  await page.goto("/journal");
  await expect(page.getByText(/· Astro Marseille$/)).toHaveCount(2);
});

// The art is decoration: Account never waits for it, and a failed download leaves the sample plain (spec §8.4).
/**
 * Routes the line-art file through `art`, and lets every other file through. The art file shares its "marseille-"
 * name with the small loader the page needs, so it's told apart by its drawings.
 */
async function routeArt(page: Page, art: (route: Route, body: string) => Promise<void>) {
  await page.route(/\/assets\/marseille-[^/]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes("<g fill=")) await art(route, body);
    else await route.fulfill({ response, body });
  });
}

test("Account shows at once while the line art is still loading, and draws it when it arrives", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("marseille-slow"));
  await offer(true);
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await routeArt(page, async (route, body) => {
    await held;
    await route.fulfill({ status: 200, contentType: "text/javascript", body });
  });
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await page.getByRole("button", { name: /^Your deck/ }).click();
  const choice = page.getByRole("dialog", { name: "Your deck" }).getByRole("radiogroup", { name: "Your deck" });
  await expect(choice.getByRole("radio", { name: /Astro Marseille/ })).toBeVisible();
  await expect(choice.getByTestId("deck-sample-placeholder")).toHaveCount(1);
  release();
  await expect(choice.locator('.card-face svg[viewBox="0 0 160 200"]')).toHaveCount(1);
  await expect(choice.getByTestId("deck-sample-placeholder")).toHaveCount(0);
});

test("Account still works when the line art fails to download", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("marseille-fail"));
  await offer(true);
  await routeArt(page, (route) => route.abort());
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete account" })).toBeVisible();
  await page.getByRole("button", { name: /^Your deck/ }).click();
  const choice = page.getByRole("dialog", { name: "Your deck" }).getByRole("radiogroup", { name: "Your deck" });
  await expect(choice.getByTestId("deck-sample-placeholder")).toHaveCount(1);
  await expect(choice.locator('.card-face svg[viewBox="0 0 160 200"]')).toHaveCount(0);
  // The choice still saves.
  await choice.getByText("Astro Marseille", { exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
});
