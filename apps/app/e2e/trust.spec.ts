import { expect, type Page } from "@playwright/test";
import { pickCard, problems, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Plan 5 Part 2: deleting one reading, the wider private switch, Download my data and the promise (mockups T1–T4).

test.setTimeout(120_000);

/** Draws today's card and returns the reading id. */
async function drawToday(page: Page) {
  await page.goto("/today");
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await pickCard(page, 13, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

async function deleteOpen(page: Page) {
  await page.getByRole("button", { name: "Delete this reading" }).click();
  await expect(page.getByText("Delete this reading? Its cards, notes and check-in go too. This can't be undone.")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
}

test("deletes today's reading; the day stays used", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("del"));
  const id = await drawToday(page);
  await deleteOpen(page);
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.locator(`a[href="/reading/${id}"]`)).toHaveCount(0);
  await page.goto("/today");
  await expect(page.getByText("You deleted today's reading. Your next free draw is tomorrow.").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Draw today's card" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Draw three pairs" })).toBeVisible();
  // Another tab trying to draw again lands back on Today with the same message.
  await page.goto("/draw/one");
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByText("You deleted today's reading. Your next free draw is tomorrow.").filter({ visible: true })).toHaveCount(1);
  // The old link no longer opens anything.
  await page.goto(`/reading/${id}`);
  await expect(page.getByRole("button", { name: "Delete this reading" })).toHaveCount(0);
});

test("deleting a reading removes its due check-in", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("del-ci"));
  const id = await drawToday(page);
  await sql`update draw_session set completed_at = now() - interval '8 days', created_at = now() - interval '8 days', local_day = (now() - interval '8 days')::date where id = ${id}`;
  await page.goto("/today");
  await expect(page.locator(`a[href="/check-in/${id}"]`).first()).toBeAttached();
  await page.goto(`/reading/${id}`);
  await deleteOpen(page);
  await page.goto("/today");
  await expect(page.locator(`a[href="/check-in/${id}"]`)).toHaveCount(0);
});

test("a private reading can't be shared, and says where it's left out", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("priv"));
  await drawToday(page);
  await expect(page.getByText("Left out of Patterns, your download and share images.")).toBeVisible();
  const share = page.getByRole("button", { name: "Share this draw" });
  await expect(share).toBeVisible();
  await page.getByRole("switch").check();
  await expect(share).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Share this draw" })).toHaveCount(0);
  await page.getByRole("switch").uncheck();
  await expect(page.getByRole("button", { name: "Share this draw" })).toBeVisible();

  // The same on an own-deck draw.
  await page.goto("/journal");
  const ownId = await page.evaluate(async () => {
    const res = await fetch("/api/own", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ spread: "one", positions: [{ card: "the-star", reversed: false }] }) });
    return ((await res.json()) as { id: string }).id;
  });
  await page.goto(`/own/${ownId}`);
  await page.getByRole("switch").check();
  await expect(page.getByRole("button", { name: "Share this draw" })).toHaveCount(0);
});

test("delete confirm layout at 360 and 1280", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("del-layout"));
  await drawToday(page);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("button", { name: "Delete this reading" }).click();
    expect(await problems(page, width), `confirm at ${width}`).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();
  }
});

test("downloads my data as one file; private readings only when ticked", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("export"));
  const id = await drawToday(page);
  await page.getByRole("switch").check();
  await page.goto("/account");
  await page.getByRole("button", { name: /^Download my data/ }).click();
  const save = page.getByRole("dialog", { name: "Download my data" }).getByRole("button", { name: "Download my data" });
  const read = async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), save.click()]);
    expect(dl.suggestedFilename()).toMatch(/^astro-data-\d{4}-\d{2}-\d{2}\.json$/);
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(await dl.path(), "utf8")) as { about: string; account: { email: string }; readings: { private: boolean; cards: { name: string }[] }[]; paid: unknown[] };
  };
  const without = await read();
  expect(without.account.email).toMatch(/^export-/);
  expect(without.readings).toEqual([]);
  await page.getByLabel("Include private readings").check();
  const withPrivate = await read();
  expect(withPrivate.readings).toHaveLength(1);
  expect(withPrivate.readings[0]!.private).toBe(true);
  expect(withPrivate.readings[0]!.cards[0]!.name).toBeTruthy();
  expect(JSON.stringify(withPrivate)).not.toContain(id);
});

test("the Astro promise opens from Account and Today, for members and guests", async ({ page, browser }) => {
  const four = ["Your daily card is free, forever", "No ads, no trackers", "Shuffles you can verify", "Your readings stay yours"];
  const check = async (p: Page) => {
    await expect(p).toHaveURL(/\/promise$/);
    await expect(p.getByRole("heading", { level: 1 })).toHaveText("Four things we'll never change.");
    for (const title of four) await expect(p.getByRole("heading", { name: title })).toBeVisible();
    await expect(p.getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy");
    await expect(p.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/terms");
  };
  await signUpVerified(page, uniqueEmail("promise"));
  await page.goto("/account");
  await page.getByRole("link", { name: "The Astro promise" }).click();
  await check(page);
  await page.goto("/today");
  await page.getByRole("link", { name: "The Astro promise" }).click();
  await check(page);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await problems(page, width), `promise at ${width}`).toEqual([]);
  }
  const guest = await browser.newPage();
  await guest.goto("/today");
  await guest.getByRole("link", { name: "The Astro promise" }).click();
  await check(guest);
  await guest.close();
});
