import { expect, type Page } from "@playwright/test";
import { pickCard, problems, readerAccount, seedPaidSetup, seedReaderSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Verified reviews of real readers (Plan 5 Part 3, mockups B3, B4), on the local stack.

test.setTimeout(180_000);
test.beforeEach(async () => {
  await seedPaidSetup();
  await seedReaderSetup();
  await sql`insert into app_setting (key, value) values ('review_comments_on', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});

/** Earlier reviews of a reader, from other people's delivered readings. */
async function pastReviews(readerId: string, stars: number[]) {
  for (const s of stars) {
    const uid = crypto.randomUUID();
    await sql`insert into "user" (id, email, name, email_verified) values (${uid}, ${`${uid}@example.com`}, '', true)`;
    const [r] = await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id, reply, delivered_at)
      values (${uid}, 'reader', 'one', 'q', 'sgd', 2000, 'ready', 'live', 'UTC', '2026-11-01', ${readerId}, ${sql.json({ paragraphs: ["x"], closing: "y" })}, now()) returning id`;
    await sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment) values (${r!.id}, ${readerId}, ${uid}, ${s}, 'Warm and useful.')`;
  }
}

/** The person asks the named reader for one card and picks it; the reader accepts and sends a one-paragraph reply. */
async function deliveredReading(page: Page, reader: { page: Page }, name: string) {
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("Should I take the new role?");
  await page.getByText("A real reader", { exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.getByText("I'll pick", { exact: true }).click();
  await page.getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("button", { name: /^Pay .+ and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  await pickCard(page, 12, 78);
  await page.getByRole("button", { name: /Turn the card|Turn your card/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await reader.page.goto("/desk");
  await reader.page.getByRole("button", { name: "Accept" }).click();
  await reader.page.locator("#p0").fill("The Star asks you to trust the pull you feel.");
  await reader.page.getByLabel("Closing line").fill("What would a good first month look like?");
  const check = reader.page.getByRole("checkbox", { name: "Check with AI" });
  if (await check.isChecked()) await check.uncheck();
  await reader.page.getByRole("button", { name: "Send reading" }).click();
  await expect(reader.page).toHaveURL(/\/desk$/, { timeout: 15_000 });
  await page.reload();
  await expect(page.getByText("The Star asks you to trust the pull you feel.")).toBeVisible({ timeout: 30_000 });
}

test("the person reviews their reader; the third review puts stars on the reader's card and in the reviews sheet", async ({ page, browser }) => {
  const orla = await readerAccount(browser, "Orla");
  await pastReviews(orla.id, [5, 4]);
  await signUpVerified(page, uniqueEmail("review"));
  await deliveredReading(page, orla, "Orla");

  const form = page.getByRole("form", { name: "How was this reading?" });
  await expect(form).toContainText("Shown with your stars on Orla's profile, without your name.");
  await form.getByRole("radio", { name: "4 of 5 stars" }).check({ force: true });
  await form.getByLabel("Add a few words (optional)").fill("Email me at me@example.com");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Please leave out links and contact details.");
  await form.getByLabel("Add a few words (optional)").fill("Kind, clear and practical.");
  await page.setViewportSize({ width: 360, height: 900 });
  expect(await problems(page, 360)).toEqual([]);
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByRole("heading", { name: "Thanks. Your review is on Orla's profile." })).toBeVisible();

  await page.goto("/ask");
  await page.getByText("A real reader", { exact: true }).click();
  await expect(page.getByRole("button", { name: /^Orla/ })).toContainText("★ 4.3 · 3 reviews");
  await page.getByRole("button", { name: "Read reviews" }).click();
  const sheet = page.getByRole("dialog", { name: "Reviews of Orla" });
  await expect(sheet).toContainText("4.3 out of 5 from 3 reviews");
  await expect(sheet).toContainText("Kind, clear and practical.");
  await expect(sheet.getByText(/^Verified reading · [A-Z][a-z]{2} \d{4}$/).first()).toBeVisible();
  expect(await problems(page, 360)).toEqual([]);
  await orla.context.close();
});

test("a reader with fewer than 3 reviews shows as a new reader, with no reviews to read", async ({ page, browser }) => {
  const nova = await readerAccount(browser, "Nova");
  await pastReviews(nova.id, [5]);
  await signUpVerified(page, uniqueEmail("review-new"));
  await page.goto("/ask");
  await page.getByText("A real reader", { exact: true }).click();
  await expect(page.getByRole("button", { name: /^Nova/ })).toContainText("New reader");
  await expect(page.getByRole("button", { name: "Read reviews" })).toHaveCount(0);
  await nova.context.close();
});

test("a reader sees their reviews on the Desk, never who or which reading, and reports one", async ({ browser }) => {
  const ivy = await readerAccount(browser, "Ivy");
  await pastReviews(ivy.id, [5, 4, 1]);
  await sql`update reader_review set comment = 'Rude and wrong.' where reader_id = ${ivy.id} and stars = 1`;
  await ivy.page.goto("/desk");
  const box = ivy.page.getByRole("region", { name: "Your reviews" });
  await expect(box).toContainText("3.3 out of 5 from 3 reviews");
  await expect(box).toContainText("You never see who wrote a review or which reading it was for.");
  const rude = box.getByRole("listitem").filter({ hasText: "Rude and wrong." });
  await rude.getByRole("button", { name: "Report" }).click();
  await rude.getByLabel("What's wrong with this review?").fill("Not something my client said.");
  await ivy.page.setViewportSize({ width: 360, height: 900 });
  expect(await problems(ivy.page, 360)).toEqual([]);
  await rude.getByRole("button", { name: "Send report" }).click();
  await expect(rude.getByRole("status")).toHaveText("Reported. The Astro team will look at it.");
  const [r] = await sql<{ report_note: string }[]>`select report_note from reader_review where reader_id = ${ivy.id} and stars = 1`;
  expect(r!.report_note).toBe("Not something my client said.");
  await ivy.context.close();
});
