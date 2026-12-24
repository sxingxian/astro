import { expect, type Page } from "@playwright/test";
import { problems, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Numbers Part A: its own tab, separate from the tarot reading; free shows the number of the day only, and every
// Numbers screen says the numbers don't change any draw.
const setOn = (on: boolean) => sql`insert into app_setting (key, value) values ('numbers_enabled', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

test.afterAll(() => setOn(false));

/** The glass date picker: with no date yet it opens on the years, then a month, then the day. */
async function pickBirth(page: Page) {
  await page.getByRole("button", { name: "Date of birth: Choose a date" }).click();
  const sheet = page.getByRole("dialog", { name: "Date of birth" });
  await sheet.getByRole("group", { name: "Year" }).getByRole("button", { name: "1990", exact: true }).click();
  await sheet.getByRole("group", { name: "Month" }).getByRole("button", { name: "May", exact: true }).click();
  await sheet.getByRole("button", { name: "Monday, 14 May 1990" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Date of birth: 14 May 1990" })).toBeFocused();
}

test("Numbers: set up once, then the free number of the day, in its own tab", async ({ page }) => {
  await setOn(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("numbers"));
  await page.goto("/today");
  const tabs = page.getByRole("navigation", { name: "App" });
  await expect(tabs.getByRole("link")).toHaveText(["Today", "Numbers", "Journal", "Ask"]);
  await expect(page.getByText("Number of the day")).toHaveCount(0); // Today is tarot only

  await tabs.getByRole("link", { name: "Numbers", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Set up your numbers" })).toBeVisible();
  await expect(page.getByText("For reflection and entertainment. These numbers don't change the outcome of any lottery or draw.")).toBeVisible();
  await pickBirth(page);
  await page.getByRole("radio", { name: "Male", exact: true }).click();
  await page.getByLabel("Full name at birth (optional)").fill("陈小明");
  await expect(page.getByText("Expression numbers use the letters A to Z, so this name doesn't add one.")).toBeVisible();
  await page.getByRole("button", { name: "Show my numbers" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter your date of birth and tick the box.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Show my numbers" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Your numbers" })).toBeVisible();
  const day = page.getByRole("heading", { name: /Number of the day/ });
  await expect(day).toBeVisible();
  // The number's digits add up to the Personal Day shown under it.
  const n = Number((await day.textContent())!.replace(/\D/g, ""));
  const pd = Number((await page.getByText(/^Personal Day \d$/).textContent())!.replace(/\D/g, ""));
  let r = n;
  while (r > 9) r = String(r).split("").reduce((a, d) => a + Number(d), 0);
  expect(r).toBe(pd);
  // Free also shows one pick from each list (the #5): a 4-digit number and a set of 6 + extra.
  const free = page.getByRole("region", { name: "Your free pick today" });
  await expect(free.getByText(/^\d{4}$/)).toBeVisible();
  await expect(free.getByText(/^(\d{1,2} ){5}\d{1,2}$/)).toBeVisible();
  await expect(free.getByText(/^extra number \d{1,2}$/)).toBeAttached();
  for (const width of [1280, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await problems(page, width)).toEqual([]);
  }
  // "Feels right" / "Not for me" on the free pick: kept on the server, taken back by tapping again.
  const yes = free.getByRole("button", { name: "Feels right" }).first();
  await yes.click();
  await expect(yes).toHaveAttribute("aria-pressed", "true");
  await expect(free.getByText("Noted. Your lists lean this way from tomorrow. This shapes which numbers feel like yours; it doesn't change any draw.")).toBeVisible();
  await free.getByRole("button", { name: "Not for me" }).last().click();
  await page.reload();
  await expect(free.getByRole("button", { name: "Feels right" }).first()).toHaveAttribute("aria-pressed", "true");
  await expect(free.getByRole("button", { name: "Not for me" }).last()).toHaveAttribute("aria-pressed", "true");
  await free.getByRole("button", { name: "Not for me" }).last().click();
  await expect(free.getByRole("button", { name: "Not for me" }).last()).toHaveAttribute("aria-pressed", "false");
  // Reset my taste clears every mark, after a confirm.
  await page.getByRole("button", { name: "Reset my taste" }).click();
  await page.getByRole("button", { name: "Clear my marks" }).click();
  await expect(page.getByText("Your marks are cleared.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset my taste" })).toHaveCount(0);
  await expect(free.getByRole("button", { name: "Feels right" }).first()).toHaveAttribute("aria-pressed", "false");
  // The top 5 lists stay behind the pass.
  await expect(page.getByText("With a Daily pass")).toBeVisible();
  await expect(page.getByText("A pass doesn't make any number more likely to come up in a draw: every number has the same chance.")).toBeVisible();
  await page.getByText("About these numbers").click();
  await expect(page.getByRole("link", { name: "1800-6-668-668" })).toHaveAttribute("href", "tel:18006668668");
  await expect(tabs.getByRole("link", { name: "Numbers", exact: true })).toHaveAttribute("aria-current", "page");

  // Turning Numbers off deletes the details and goes back to the set-up form.
  await page.getByRole("button", { name: "Turn Numbers off" }).click();
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Set up your numbers" })).toBeVisible();
});

test("Numbers: hidden while switched off", async ({ page }) => {
  await setOn(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("numbersoff"));
  await page.goto("/today");
  await expect(page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Numbers" })).toHaveCount(0);
  await page.goto("/numbers");
  await expect(page.getByRole("heading", { level: 1, name: "Nothing here" })).toBeVisible();
});

test("Numbers: a Daily pass opens the top 5, the reasons and the week ahead", async ({ page }) => {
  await setOn(true);
  // Daily pass prices in both modes and currencies, synced on the stand-in Stripe; live mode, so anyone can buy.
  await sql`delete from price where product = 'daily_pass'`;
  const amounts: Record<string, number> = {};
  for (const [spread, sgd, usd] of [["d14", 1200, 900], ["d30", 2200, 1600]] as const)
    for (const m of ["test", "live"] as const) {
      const tag = m === "test" ? "_test" : "";
      await sql`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('daily_pass', ${spread}, 'sgd', ${m}, ${sgd}, ${`price_sgd_pass_${spread}${tag}`}), ('daily_pass', ${spread}, 'usd', ${m}, ${usd}, ${`price_usd_pass_${spread}${tag}`})`;
      Object.assign(amounts, { [`price_sgd_pass_${spread}${tag}`]: sgd, [`price_usd_pass_${spread}${tag}`]: usd });
    }
  await fetch("http://127.0.0.1:8798/v1/test/amounts", { method: "POST", body: JSON.stringify(amounts) });
  await sql`insert into app_setting (key, value) values ('stripe_mode', '"live"'::jsonb) on conflict (key) do update set value = excluded.value`;

  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("numberspass"));
  await page.goto("/numbers");
  await pickBirth(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Show my numbers" }).click();

  // The offer: 30 days chosen first, priced by the server.
  await expect(page.getByRole("radio", { name: "30 days" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("US$ 16.00")).toBeVisible();
  await page.getByRole("radio", { name: "14 days" }).click();
  await expect(page.getByText("US$ 9.00")).toBeVisible();
  await page.getByRole("radio", { name: "30 days" }).click();
  await page.getByRole("button", { name: "Continue to payment" }).click();

  // Back from the stand-in Stripe: the pass is open.
  await expect(page.getByRole("heading", { level: 1, name: "Your top 5 today" })).toBeVisible();
  await expect(page.getByText("Daily pass · 30 days left")).toBeVisible();
  await expect(page).toHaveURL(/\/numbers$/);
  const list = page.getByRole("list").filter({ has: page.getByRole("button", { name: /resonance/ }) });
  await expect(list.getByRole("button")).toHaveCount(5);
  await expect(list.getByRole("button").first()).toContainText("resonance 100 of 100");
  await expect(page.getByText("Number of the day · week ahead")).toBeVisible();
  await expect(page.getByText("For reflection and entertainment. These numbers don't change the outcome of any lottery or draw.")).toBeVisible();

  await page.getByRole("radio", { name: "6 + extra from 1–49" }).click();
  await expect(list.getByRole("button").first()).toContainText(/extra number \d+/);
  await list.getByRole("button").first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Why this number/ })).toBeFocused();
  await expect(page.getByRole("heading", { name: /^Digit \d/ }).first()).toBeVisible();
  await expect(page.getByText("Resonance shows how well a number fits your profile today. It says nothing about any draw: every number has the same chance.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "How does this set feel to you?" })).toBeVisible();
  await page.getByRole("button", { name: "Not for me" }).click();
  await expect(page.getByRole("button", { name: "Not for me" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "‹ Your top 5" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your top 5 today" })).toBeVisible();
  await expect(list.getByRole("button").first()).toContainText("Not for me"); // the marked row says so

  // Numbers for the date: the same for everyone, today to 6 days ahead.
  await page.getByRole("link", { name: "Numbers for the date" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Numbers for the date" })).toBeVisible();
  const dates = page.getByRole("radiogroup", { name: "Date" }).getByRole("radio");
  await expect(dates).toHaveCount(7);
  await expect(dates.first()).toHaveAttribute("aria-checked", "true");
  await dates.nth(3).click();
  await expect(dates.nth(3)).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("heading", { name: /Number of the date/ })).toBeVisible();
  await expect(page.getByText(/^Its digits add up to the Universal Day, \d\.$/)).toBeVisible();
  await expect(page.getByRole("main").getByRole("list").last().getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText("For reflection and entertainment. These numbers don't change the outcome of any lottery or draw.")).toBeVisible();

  // Today is kept: it shows in the last 90 days, reached from Journal too.
  await page.goto("/journal");
  await page.getByRole("navigation", { name: /filter/i }).getByRole("link", { name: "Numbers" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your last 90 days" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("list").last().getByRole("listitem")).toHaveCount(1);

  // Desktop: both lists side by side, with the reasons for the chosen number beside them.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/numbers");
  await expect(page.getByRole("heading", { level: 2, name: "4-digit" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "6 + extra from 1–49" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Why this number/ })).toBeVisible();
  const sets = page.getByRole("region", { name: "6 + extra from 1–49" });
  await sets.getByRole("button").nth(1).click();
  await expect(sets.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/6 \+ extra from 1–49 · #2 · resonance/)).toBeVisible();
});

