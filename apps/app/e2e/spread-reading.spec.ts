import { expect } from "@playwright/test";
import { pickCard, readerAccount, seedPaidSetup, seedReaderSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Professional reader plan, Part 1 (boards 2–5): reading the spread as a whole, each pair's elements in plain words,
// and the take-away that leads into the reading's note.

test("Three pairs: the spread as a whole, each pair's elements, and a question that leads into the note", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("reader-three"));
  await page.goto("/draw/three");
  for (const n of [2, 9, 17]) await pickCard(page, n, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 44]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);

  const notes = page.getByTestId("spread-notes");
  await expect(notes.getByRole("heading", { name: "Reading the spread" })).toBeVisible();
  await expect(notes).toContainText(/^Reading the spreadFrom [a-z][^,]* to [a-z].*, and on toward [a-z]/);
  // One plain-words line per pair; on phones only the shown pair is visible.
  await expect(page.getByTestId("pair-bond")).toHaveCount(3);
  await expect(page.getByTestId("pair-bond").first()).toContainText(/(Fire|Water|Air|Earth)/);

  const take = page.getByTestId("take-away");
  await expect(take.getByRole("heading", { name: "Sit with this" })).toBeVisible();
  await expect(page.getByTestId("reflect-question")).toHaveText(/\?$/);
  await take.getByRole("button", { name: "Write about this" }).click();
  const box = page.locator("textarea#note");
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute("placeholder", (await page.getByTestId("reflect-question").textContent())!);
});

test("Oracle card of the day: an affirmation and a question; guests see them without the note button", async ({ page, browser }) => {
  await sql`insert into app_setting (key, value) values ('oracle_readings', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
  try {
    await signUpVerified(page, uniqueEmail("reader-oracle"));
    await page.goto("/draw/oracle-one");
    await pickCard(page, 9, 52);
    await page.getByRole("button", { name: "Turn your card" }).click();
    await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
    const take = page.getByTestId("take-away");
    await expect(take.getByRole("heading", { name: "Say it" })).toBeVisible();
    await expect(take).toContainText("Ask yourself");
    await expect(page.getByTestId("reflect-question")).toHaveText(/\?$/);
    await expect(take.getByRole("button", { name: "Write about this" })).toBeVisible();
  } finally {
    await sql`delete from app_setting where key = 'oracle_readings'`;
  }

  // A guest's card of the day: the question, but no note to write in.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/draw/one");
  await pickCard(guest, 4, 78);
  await guest.getByRole("button", { name: "Turn the card" }).click();
  await expect(guest).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  await guest.getByRole("button", { name: "Skip" }).first().click().catch(() => {});
  await expect(guest.getByTestId("reflect-question")).toHaveText(/\?$/);
  await expect(guest.getByTestId("take-away").getByRole("button")).toHaveCount(0);
});

test("a reader's Desk shows the same notes for Three pairs, as a starting point", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await seedPaidSetup();
  await seedReaderSetup();
  const vega = await readerAccount(browser, "Vega");
  await signUpVerified(page, uniqueEmail("reader-desk"));
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What do I need to understand about this year?");
  await page.getByText("A real reader", { exact: true }).click();
  await page.getByRole("button", { name: /^Vega/ }).click();
  await page.getByText("I'll pick", { exact: true }).click();
  await page.getByRole("radio", { name: /Three pairs/ }).click();
  await page.getByRole("button", { name: /^Pay .+ and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  for (const n of [2, 9, 17]) await pickCard(page, n, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 44]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });

  await vega.page.goto("/desk");
  await vega.page.getByRole("button", { name: "Accept" }).click();
  const notes = vega.page.getByTestId("spread-notes");
  await expect(notes.getByRole("heading", { name: "Reading the spread" })).toBeVisible();
  await expect(notes).toContainText("A starting point, not a script");
  await vega.context.close();
});
