import { expect } from "@playwright/test";
import { openPicked, pickCard, problems, seedPaidSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Plan 5 Part 4b: seasonal spreads. The fixed seasons depend on the calendar, so this uses the Birthday spread, which
// opens on the day the person saves as their birthday: today, in their own time zone.

test.setTimeout(120_000);
test.beforeEach(async () => {
  await seedPaidSetup();
});

/** Today's month and day ("MM-DD") in the person's saved time zone. */
async function todayFor(email: string) {
  const [u] = await sql<{ md: string }[]>`select to_char(now() at time zone time_zone, 'MM-DD') as md from "user" where email = ${email}`;
  return u!.md;
}

test("a birthday spread: saved in Account, drawn from Today, read, kept once and deleted", async ({ page }) => {
  const email = uniqueEmail("season");
  await signUpVerified(page, email);
  await expect(page.getByRole("link", { name: "Add your birthday in Account to get a birthday spread." })).toBeVisible();

  const [month, day] = (await todayFor(email)).split("-");
  await page.goto("/account#birthday");
  await page.getByLabel("Month").selectOption(month!);
  await page.getByLabel("Day", { exact: true }).selectOption(day!);
  await page.getByRole("button", { name: "Save birthday" }).click();
  await expect(page.getByText("Birthday saved.")).toBeVisible();

  await page.goto("/today");
  const card = page.getByRole("region", { name: "Birthday spread" });
  await expect(card).toContainText("Three cards for your new year of life.");
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await problems(page, width)).toEqual([]);
  }
  await card.getByRole("link", { name: "Draw this spread" }).click();
  await expect(page.getByRole("heading", { name: "Choose 3 cards" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your picks: 0 of 3" }).getByRole("listitem")).toHaveText(["The year you're leaving", "Your gift this year", "Your lesson this year"]);
  for (const n of [3, 40, 71]) await pickCard(page, n, 78);
  await openPicked(page);

  await expect(page).toHaveURL(/\/season\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Birthday spread");
  for (const pos of ["The year you're leaving", "Your gift this year", "Your lesson this year"]) await expect(page.getByText(pos, { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Your gift this year" }).click();
  await expect(page.getByText("A strength to lean on in the year ahead.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Ask AI · / })).toBeVisible();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await problems(page, width)).toEqual([]);
  }

  // Verify works like the daily card: one sealed deck of 78.
  await page.getByRole("link", { name: "Verify this shuffle" }).click();
  await expect(page).toHaveURL(new RegExp(`/reading/${id}/verify\\?from=/season/${id}$`));
  await expect(page.getByRole("link", { name: "Back", exact: true })).toHaveAttribute("href", `/season/${id}`);
  await expect(page.getByText("Matches ✓").first()).toBeVisible();

  // Today now links to it; the Journal lists it by name.
  await page.goto("/today");
  await page.getByRole("region", { name: "Birthday spread" }).getByRole("link", { name: "See your spread" }).click();
  await expect(page).toHaveURL(new RegExp(`/season/${id}$`));
  await page.goto("/journal");
  await expect(page.getByText(/Birthday spread/).first()).toBeVisible();

  // An AI reading is offered at the Three pairs price, on the shared Ask form.
  await page.goto(`/season/${id}/ask`);
  await expect(page.getByText("Birthday spread").first()).toBeVisible();
  await expect(page.getByLabel("Your question")).toBeVisible();

  // Deleting doesn't reopen the season.
  await page.goto(`/season/${id}`);
  await page.getByRole("button", { name: "Delete this reading" }).click();
  await expect(page.getByText("The season stays used, so it can't be drawn again.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await page.goto("/today");
  await expect(page.getByRole("region", { name: "Birthday spread" })).toHaveCount(0);
});

test("the birthday spread in Chinese", async ({ page }) => {
  const email = uniqueEmail("season-zh");
  await signUpVerified(page, email);
  await sql`update "user" set birthday = ${await todayFor(email)}, birthday_set_at = now() where email = ${email}`;
  expect((await page.request.put("/api/locale", { headers: { origin: new URL(page.url()).origin }, data: { locale: "zh" } })).ok()).toBe(true);
  await page.goto("/today");
  const card = page.getByRole("region", { name: "生日牌阵" });
  await expect(card).toContainText("三张牌，迎接你新的一岁。");
  await card.getByRole("link", { name: "抽这个牌阵" }).click();
  await expect(page.getByRole("heading", { name: "选3张牌" })).toBeVisible();
  await expect(page.locator(".pick-slots > li")).toHaveText(["告别的这一岁", "今年的礼物", "今年的功课"]);
});
