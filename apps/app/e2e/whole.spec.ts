import { expect, type Page, type Request } from "@playwright/test";
import { localDay } from "@astro/draw";
import { openPicked, pickCard, readerAccount, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Owner, 24 Dec: a screen appears whole. Never half of it, then a jump; never one screen on the way to another.
const set = (k: string, on: boolean) => sql`insert into app_setting (key, value) values (${k}, ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const PARTS = ["numbers_enabled", "ziwei_enabled", "oracle_readings", "guidance_cards"];
test.beforeAll(async () => void (await Promise.all(PARTS.map((k) => set(k, true)))));
test.afterAll(async () => void (await sql`delete from app_setting where key in ${sql(PARTS)}`));

/** Every answer comes late, and each at its own time, so parts that load one by one can't hide it. */
let waiting = 0;
let last = 0;
async function slow(page: Page) {
  const ended = (r: Request) => void (new URL(r.url()).pathname.startsWith("/api/") && ((waiting = Math.max(0, waiting - 1)), (last = Date.now())));
  page.on("request", (r) => void (new URL(r.url()).pathname.startsWith("/api/") && waiting++));
  page.on("requestfinished", ended);
  page.on("requestfailed", ended);
  await page.route("**/api/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const late = [...(pathname + search)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 7, 0) * 60;
    await new Promise((r) => setTimeout(r, 120 + late));
    await route.continue().catch(() => undefined);
  });
}

/** What can be read on the screen, each time it changes; "…" while only a placeholder (or nothing) shows. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __seen: string[] };
    w.__seen = [];
    const tick = () => {
      const text = (document.querySelector("main")?.innerText ?? "").replace(/\s+/g, " ").trim();
      const now = text === "" || text === "Loading" ? "…" : text;
      if (w.__seen.at(-1) !== now) w.__seen.push(now);
      requestAnimationFrame(tick);
    };
    tick();
  });

/** Opens `path` from Today, the way a tap does, and gives what showed on the way. */
async function open(page: Page, path: string, lands: string | RegExp = path) {
  waiting = 0;
  await page.goto("/today");
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect.poll(() => waiting === 0 && Date.now() - last > 300).toBe(true);
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await watch(page);
  await page.evaluate((href) => {
    const a = document.body.appendChild(document.createElement("a"));
    a.href = href;
    a.click();
    a.remove();
  }, path);
  await expect(page).toHaveURL((u) => (typeof lands === "string" ? u.pathname + u.search === lands : lands.test(u.pathname)));
  // Until every answer is in, nothing asks for more, and no placeholder is left.
  await expect.poll(() => waiting === 0 && Date.now() - last > 700, { timeout: 20_000 }).toBe(true);
  await expect(page.locator("main [aria-busy]")).toHaveCount(0);
  return page.evaluate(() => {
    const w = window as unknown as { __seen?: string[]; __kept?: boolean };
    return { kept: w.__kept === true, steps: (w.__seen ?? []).slice(1).filter((s) => s !== "…").map((s) => s.slice(0, 90)) };
  });
}

async function fillBirth(page: Page) {
  await page.getByRole("button", { name: "Date of birth: Choose a date" }).click();
  const sheet = page.getByRole("dialog", { name: "Date of birth" });
  await sheet.getByRole("group", { name: "Year" }).getByRole("button", { name: "1990", exact: true }).click();
  await sheet.getByRole("group", { name: "Month" }).getByRole("button", { name: "May", exact: true }).click();
  await sheet.getByRole("button", { name: "Monday, 14 May 1990" }).click();
}
async function fillChart(page: Page) {
  await fillBirth(page);
  await page.getByRole("radiogroup", { name: "Time of birth" }).getByRole("radio").last().click();
  await page.getByRole("textbox", { name: "Place of birth" }).fill("Singapore");
  await page.getByRole("button", { name: /^Singapore/ }).first().click();
  await page.getByRole("radiogroup", { name: "Calculate as" }).getByRole("radio").first().click();
}

test("every screen appears whole, in place, with and without a Daily pass", async ({ browser }) => {
  test.setTimeout(420_000);
  // A reader's account: it has every screen, the Desk too.
  const { page, id } = await readerAccount(browser, "Whole");
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/draw/one");
  await pickCard(page, 20, 78);
  await openPicked(page);
  await expect(page).toHaveURL(/\/reading\//);
  const reading = new URL(page.url()).pathname;
  await page.goto("/chart");
  await fillChart(page);
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("link", { name: "Add someone" })).toBeVisible();
  await page.goto("/chart/people/new");
  await page.getByLabel("Name or nickname").fill("Jamie");
  await fillChart(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save their chart" }).click();
  await expect(page).toHaveURL(/\/chart\/people\/[0-9a-f-]{36}$/);
  const person = new URL(page.url()).pathname;
  await page.goto("/numbers");
  await fillBirth(page);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Show my numbers" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your numbers" })).toBeVisible();

  await slow(page);
  const found: Record<string, unknown> = {};
  const check = async (paths: string[], tag = "") => {
    for (const path of paths) {
      const { kept, steps } = await open(page, path);
      if (!kept || steps.length !== 1) found[path + tag] = { kept, steps };
    }
  };
  const chart = ["/numbers", "/numbers/date", "/numbers/history", "/chart", "/chart/year", "/chart/ask", "/chart/people/new", person, `/chart/year?person=${person.split("/").pop()}`];
  await check([...chart, "/ask", "/journal", "/journal/patterns", "/account", "/own/new", reading, "/how-we-read", "/promise", "/terms"]);
  await check(["/draw/three", "/draw/oracle-one", "/draw/spread/sao", "/desk", "/desk/log", "/desk/log/new", "/desk/earnings", "/desk/profile"]);
  // Already drawn today: straight to the reading, with no fan on the way.
  const drawn = await open(page, "/draw/one", reading);
  if (!drawn.kept || drawn.steps.length !== 1) found["/draw/one, already drawn"] = drawn;
  const today = localDay(new Date(), "UTC");
  await sql`insert into daily_pass (user_id, days, status, currency, amount_minor, stripe_mode, time_zone, starts_on, ends_on)
    values (${id}, 30, 'paid', 'sgd', 500, 'test', 'UTC', ${today}::date - 1, ${today}::date + 20)`;
  await check(chart.slice(0, 4), " with a pass");
  expect(found).toEqual({});
});

test("a Theme card first: Draw goes straight to the guidance card, with no fan on the way", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("wholetheme"));
  await page.getByRole("radiogroup", { name: "Read with" }).getByRole("radio", { name: "Tarot + Oracle" }).click();
  const saved = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/"));
  await page.getByRole("radiogroup", { name: "Guidance card role" }).getByRole("radio", { name: "Theme" }).click();
  await saved;
  await slow(page);
  const { kept, steps } = await open(page, "/draw/one", /^\/guidance\//);
  expect(kept).toBe(true);
  expect(steps).toEqual([expect.stringContaining("Draw your guidance card")]);
});
