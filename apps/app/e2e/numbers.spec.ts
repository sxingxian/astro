import { expect } from "@playwright/test";
import { signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Numbers Part A: its own tab, separate from the tarot reading; free shows the number of the day only, and every
// Numbers screen says the numbers don't change any draw.
const setOn = (on: boolean) => sql`insert into app_setting (key, value) values ('numbers_enabled', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

test.afterAll(() => setOn(false));

test("Numbers: set up once, then the free number of the day, in its own tab", async ({ page }) => {
  await setOn(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("numbers"));
  await page.goto("/today");
  const tabs = page.getByRole("navigation", { name: "App" });
  await expect(tabs.getByRole("link")).toHaveText(["Today", "Numbers", "Ask", "Journal"]);
  await expect(page.getByText("Number of the day")).toHaveCount(0); // Today is tarot only

  await tabs.getByRole("link", { name: "Numbers", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Set up your numbers" })).toBeVisible();
  await expect(page.getByText("For reflection and entertainment. These numbers don't change the outcome of any lottery or draw.")).toBeVisible();
  await page.getByLabel("Date of birth").fill("1990-05-14");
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
  // Nothing beyond the number of the day is shown free.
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
