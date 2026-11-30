import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { pickCard, problems, seedPaidSetup, signUpVerified, test, uniqueEmail } from "./helpers";

// Plan 5 Part 1: sharing a draw as an image made in the browser (mockups S1–S4).

test.setTimeout(120_000);

async function drawToday(page: Page) {
  await page.goto("/today");
  await page.getByRole("link", { name: "Draw today's card" }).click();
  await pickCard(page, 13, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page).toHaveURL(/\/reading\//);
}

/** Width and height from a PNG's header. */
async function pngSize(path: string) {
  const b = await readFile(path);
  expect(b.subarray(1, 4).toString("latin1")).toBe("PNG");
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Share this draw" }).click();
  const sheet = page.getByRole("dialog", { name: "Share your draw" });
  const preview = sheet.getByRole("img", { name: "Preview of the image" });
  // Drawing a 1080 px image can take a few seconds when the test machine is busy.
  await expect(preview).toBeVisible({ timeout: 15_000 });
  // The preview must really load under the page's security policy (images from 'self' and data: only).
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  return sheet;
}

test("shares a daily draw privately by default", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpVerified(page, uniqueEmail("share"));
  await drawToday(page);
  const sheet = await openSheet(page);
  await expect(sheet.getByRole("button", { name: "Story" })).toHaveAttribute("aria-pressed", "true");
  // A daily draw has no question, so only the reading-line tick shows, and it starts off.
  await expect(sheet.getByLabel("Include my question")).toHaveCount(0);
  await expect(sheet.getByLabel("Include a line from the reading")).not.toBeChecked();

  const [story] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  expect(story.suggestedFilename()).toMatch(/^astro-\d{4}-\d{2}-\d{2}\.png$/);
  expect(await pngSize(await story.path())).toEqual({ width: 1080, height: 1920 });

  await sheet.getByRole("button", { name: "Square" }).click();
  await expect(sheet.getByRole("button", { name: "Square" })).toHaveAttribute("aria-pressed", "true");
  const [square] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  expect(await pngSize(await square.path())).toEqual({ width: 1080, height: 1080 });

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Share this draw" })).toBeFocused();
});

test("falls back to copying when files can't be shared", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true });
  });
  await signUpVerified(page, uniqueEmail("share-copy"));
  await drawToday(page);
  let sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Share…" }).click();
  await expect(sheet.getByText("Image copied. Paste it into a post or chat.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "write", { value: () => Promise.reject(new Error("blocked")), configurable: true });
  });
  sheet = await openSheet(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Share…" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.png$/);
  await expect(sheet.getByText("Saved. Attach it to a post or chat.")).toBeVisible();
});

test("own-deck and paid readings have Share too", async ({ page }) => {
  await seedPaidSetup();
  await signUpVerified(page, uniqueEmail("share-own"));
  await page.goto("/journal");
  const id = await page.evaluate(async () => {
    const res = await fetch("/api/own", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ spread: "one", positions: [{ card: "the-star", reversed: false }], question: "Where is my hope?" })
    });
    return ((await res.json()) as { id: string }).id;
  });
  await page.goto(`/own/${id}`);
  const sheet = await openSheet(page);
  await expect(sheet.getByLabel("Include my question")).not.toBeChecked();
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: /^Ask AI/ }).click();
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Share this draw" })).toBeVisible();
});

test("layout rules at 360 and 1280 for the open sheet", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("share-layout"));
  await drawToday(page);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const sheet = await openSheet(page);
    expect(await problems(page, width), `sheet at ${width}`).toEqual([]);
    const box = await sheet.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
  }
});

test("counts one share image per image made, with nothing about the person", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); // opens in Story, so Square is a new image
  await signUpVerified(page, uniqueEmail("share-count"));
  await drawToday(page);
  const counts: { body: string | null; cookie: boolean }[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/count/share")) counts.push({ body: r.postData(), cookie: true });
  });
  const sheet = await openSheet(page);
  await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  await expect.poll(() => counts.length).toBe(1);
  expect(counts[0]!.body ?? "").toBe("");
  // A different image (another shape) counts again, and Save hands over the new shape, never the old one.
  await sheet.getByRole("button", { name: "Square" }).click();
  const [square] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Save image" }).click()]);
  expect(await pngSize(await square.path())).toEqual({ width: 1080, height: 1080 });
  await expect.poll(() => counts.length).toBe(2);
});
