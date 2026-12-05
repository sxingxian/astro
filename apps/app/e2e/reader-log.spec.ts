import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { signUpVerified, sql, test, uniqueEmail } from "./helpers";

async function becomeReader(page: Page) {
  const email = uniqueEmail("logger");
  await signUpVerified(page, email);
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  const [v] = await sql<{ v: string }[]>`select coalesce(max(id), 0) as v from text_version where kind = 'guidelines'`;
  await sql`insert into reader_role (user_id) values (${u!.id})`;
  await sql`insert into guideline_acceptance (user_id, version) values (${u!.id}, ${Number(v!.v)})`;
}

async function pick(page: Page, slot: RegExp | null, query: string, card: string, reversed = false) {
  if (slot) await page.getByRole("button", { name: slot }).click();
  const d = page.getByRole("dialog", { name: "Which card did you draw?" });
  await d.getByLabel("Search cards").fill(query);
  await d.getByRole("button", { name: card, exact: true }).click();
  if (reversed) await d.getByRole("radio", { name: "Reversed" }).click();
  await d.getByRole("button", { name: "Use this card" }).click();
  await expect(d).toBeHidden();
}

test("a reader records a three-pair reading, edits it, downloads the log and deletes the entry", async ({ page }) => {
  test.setTimeout(90_000);
  await becomeReader(page);
  await page.goto("/desk/log");
  await expect(page.getByText("Only you can see this, not Astro staff.").first()).toBeVisible();
  await page.getByRole("link", { name: "Record a reading" }).click();

  await page.getByLabel("Who you read for").fill("Hannah");
  // One date button and a calendar, shown as "05 Nov 2026" whatever the browser's language. Future days can't be picked.
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 5);
  const shown = `05 ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][last.getMonth()]} ${last.getFullYear()}`;
  await page.getByRole("button", { name: /^Date: / }).click();
  const cal = page.getByRole("dialog", { name: "Date" });
  await expect(cal.getByRole("button", { name: "Next month" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(cal).toBeHidden();
  await page.getByRole("button", { name: /^Date: / }).click();
  await cal.getByRole("button", { name: "Previous month" }).click();
  await cal.getByRole("button", { name: new RegExp(`, ${shown}$`) }).click();
  await expect(cal).toBeHidden();
  await expect(page.getByRole("button", { name: `Date: ${shown}` })).toBeVisible();
  await page.getByLabel("Their question (optional)").fill("Should I go back to school?");
  await page.getByRole("radio", { name: "Three pairs" }).click();
  await expect(page.getByText("A Major per position, with a Minor clarifier")).toBeVisible();
  await pick(page, /^Past · Major:/, "fool", "The Fool");
  await pick(page, /^Past · Minor clarifier:/, "two cups", "Two of Cups");
  await pick(page, /^Present · Major:/, "hermit", "The Hermit", true);
  await pick(page, /^Present · Minor clarifier:/, "ace wands", "Ace of Wands");
  await pick(page, /^Future · Major:/, "star", "The Star");
  await pick(page, /^Future · Minor clarifier:/, "king swords", "King of Swords");
  await page.getByRole("button", { name: "Add another card" }).click(); // opens the card list straight away
  await pick(page, null, "eight cups", "Eight of Cups");
  await page.getByLabel("Goes with").selectOption({ label: "Present" });
  await page.getByLabel("Your notes").fill("Torn between security and growth.");
  await page.getByRole("button", { name: "Save to my log" }).click();
  await expect(page.getByText("Check the reading")).toBeVisible(); // consent is needed
  await page.getByLabel("They're happy for me to keep a note of this reading.").check();
  await page.getByRole("button", { name: "Save to my log" }).click();

  await expect(page).toHaveURL(/\/desk\/log$/);
  const row = page.getByRole("row", { name: /Hannah/ }); // desktop: a table, as in mockup D4
  await expect(row).toContainText(shown);
  await expect(row).toContainText("The Hermit (reversed)");
  await expect(row).toContainText("The Fool + Two of Cups");

  await row.getByRole("link", { name: "Hannah" }).click();
  await expect(page.getByRole("heading", { name: "Edit reading" })).toBeVisible();
  await expect(page.getByLabel("Goes with")).toHaveValue("1");
  await page.getByLabel("Your notes").fill("She already knows.");
  await page.getByRole("button", { name: "Save to my log" }).click();
  await expect(page).toHaveURL(/\/desk\/log$/);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download CSV" }).click()]);
  const csv = readFileSync((await download.path())!, "utf8");
  expect(csv).toContain('"Hannah"');
  expect(csv).toContain("She already knows.");

  await page.getByRole("link", { name: /Hannah/ }).click();
  await page.getByRole("button", { name: "Delete this reading" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/\/desk\/log$/);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});

test("someone without the reader role gets 404 for the log and its API", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("notreader"));
  // The pages are static files now, so the screen says it isn't there; the API refuses outright.
  await page.goto("/desk/log");
  await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(0);
  const api = await page.request.get("/api/reader/log/export");
  expect(api.status()).toBe(403);
});
