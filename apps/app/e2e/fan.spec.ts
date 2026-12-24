import { expect, type Browser, type Page } from "@playwright/test";
import { newVisitor, pickCard, signUpVerified, test, uniqueEmail } from "./helpers";

const stage = (page: Page) => page.getByTestId("fan-stage");
/** From the top of the fan to the middle of its cards (their feet are behind the world). */
const ON_CARDS = 115;
const lifted = (page: Page) => page.locator("[data-lifted]");

async function openOneCard(page: Page) {
  await page.goto("/draw/one");
  await expect(stage(page)).toBeVisible();
  await page.waitForTimeout(1500); // the fan-out settles
}

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
  test(`sliding across the fan lifts one card; tapping it picks it (${viewport.width} px)`, async ({ browser }) => {
    const ctx = await newVisitor(browser);
    const page = await ctx.newPage();
    await page.setViewportSize(viewport);
    await openOneCard(page);
    const box = (await stage(page).boundingBox())!;
    const cx = box.x + box.width / 2;
    const y = box.y + ON_CARDS;
    await page.mouse.move(cx - 40, y);
    await page.mouse.move(cx, y, { steps: 5 });
    await expect(lifted(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

    // Holding the pointer in the left edge zone turns the fan.
    const before = await stage(page).getAttribute("data-rot");
    await page.mouse.move(box.x + 20, y);
    await page.waitForTimeout(1000);
    expect(await stage(page).getAttribute("data-rot")).not.toBe(before);

    // Leaving the fan lowers the card again.
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(lifted(page)).toHaveCount(0);

    // A tap picks: the card leaves the fan, turns over on its place, and can't be put back.
    await page.mouse.move(cx, y);
    await expect(lifted(page)).toHaveCount(1);
    const card = page.getByRole("button", { name: (await lifted(page).getAttribute("aria-label"))!, exact: true });
    await page.mouse.click(cx, y);
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Here is your card" })).toBeVisible();
    await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Open your reading" })).toBeEnabled();
    await expect(card).toHaveCSS("opacity", "0");
    await expect(card).toBeDisabled();
    await ctx.close();
  });
}

test("a card that couldn't be saved goes back to the deck, face down", async ({ browser }) => {
  const ctx = await newVisitor(browser);
  const page = await ctx.newPage();
  await openOneCard(page);
  await page.route("**/api/draw/pick", (r) => r.abort());
  const card = page.getByRole("button", { name: "Card 40 of 78" });
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText("That didn't go through. Please try again.");
  await expect(card).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Open your reading" })).toBeDisabled();
  await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(0);
  await ctx.close();
});

test("leaving half-way keeps the cards already turned", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("resume"));
  await page.goto("/draw/three");
  for (const n of [4, 9]) await pickCard(page, n, 22);
  const names = () => page.locator(".pick-slots").getByRole("img").evaluateAll((all) => all.map((x) => x.getAttribute("aria-label")));
  await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(2);
  const before = await names();
  await page.reload();
  await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(2);
  expect(await names()).toEqual(before);
  await expect(page.getByRole("list", { name: "Your picks: 2 of 3" })).toBeVisible();
  await pickCard(page, 1, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  // The themes stay in sight, each beside its clarifier's place.
  await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(3);
});

test("a quick tap inside an edge zone picks the card under it, even while the fan turns", async ({ browser }) => {
  const ctx = await newVisitor(browser);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await openOneCard(page);
  const box = (await stage(page).boundingBox())!;
  const y = box.y + ON_CARDS;
  await page.mouse.move(box.x + 70, y, { steps: 4 });
  await page.waitForTimeout(300); // the fan is turning under the pointer
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
  await ctx.close();
});

test("the 22-card Majors fan works by keyboard, and only positions are sent", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("fan"));
  await page.goto("/draw/three");
  await expect(stage(page)).toBeVisible();
  const first = page.getByRole("button", { name: /^Card \d+ of 22$/ }).and(page.locator('[tabindex="0"]'));
  await first.focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  const sent: Record<string, unknown>[] = [];
  page.on("request", (r) => void (r.url().includes("/api/draw/pick") && sent.push(r.postDataJSON() as Record<string, unknown>)));
  const enter = async (n: number) => {
    await page.keyboard.press("Enter");
    await expect.poll(() => sent.length).toBe(n);
    await expect(page.locator(".pick-slots").getByRole("img")).toHaveCount(n); // turned over: saved and shown
  };
  await enter(1);
  await expect(page.getByRole("button", { name: "Card 4 of 22" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("End");
  await enter(2);
  await page.keyboard.press("ArrowLeft");
  await enter(3);
  // One card at a time, each request adding to the last; nothing but places is sent.
  for (const body of sent) expect(Object.keys(body).sort()).toEqual(["partial", "positions", "sessionId", "stage"]);
  expect(sent.map((b) => b.positions)).toEqual([[3], [3, 21], [3, 21, 20]]);
  // The keyboard carries on to the button.
  await expect(page.getByRole("button", { name: "Next: choose clarifiers" })).toBeFocused();
});

test("with Reduce Motion the fan doesn't animate", async ({ browser }) => {
  const ctx = await newVisitor(browser);
  const page = await ctx.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/draw/one");
  await expect(stage(page)).toBeVisible();
  const duration = await page.getByRole("button", { name: "Card 40 of 78" }).evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
  await ctx.close();
});

test("desktop: the fan fills the screen under the menu, with a place for each card", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("fandesk"));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/draw/three");
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your picks: 0 of 3" })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900);
});

test("phone: everything needed to pick fits on a 390 × 844 screen", async ({ browser }) => {
  const ctx = await newVisitor(browser);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await openOneCard(page);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  const button = (await page.getByRole("button", { name: "Open your reading" }).boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(844);
  // The arrows turn the deck without dragging.
  const before = await stage(page).getAttribute("data-rot");
  await page.getByRole("button", { name: "Turn the deck towards the last card" }).click();
  expect(await stage(page).getAttribute("data-rot")).not.toBe(before);
  await ctx.close();
});

/** A phone: touch input, as on iOS and Android. */
async function phone(browser: Browser) {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "cf-connecting-ip": `10.7.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}` } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  /** A finger swipe from x0 to x1 across the fan, lasting about `ms`. */
  const swipe = async (x0: number, x1: number, y: number, ms = 160) => {
    await touch("touchStart", x0, y);
    for (let k = 1; k <= 10; k++) {
      await page.waitForTimeout(ms / 10);
      await touch("touchMove", x0 + ((x1 - x0) * k) / 10, y);
    }
    await touch("touchEnd", x1, y);
  };
  return { ctx, page, swipe };
}

/** The fan's turn, read every 25 ms for `ms`. */
async function track(page: Page, ms: number) {
  const seen: number[] = [];
  for (let t = 0; t < ms; t += 25) {
    seen.push(Number(await stage(page).getAttribute("data-rot")));
    await page.waitForTimeout(25);
  }
  return seen;
}

for (const dir of [-1, 1]) {
  test(`phone: a finger swipe ${dir < 0 ? "left" : "right"} turns the fan the same way, then it coasts to a stop with no jump back`, async ({ browser }) => {
    const { ctx, page, swipe } = await phone(browser);
    await openOneCard(page);
    const box = (await stage(page).boundingBox())!;
    const cx = box.x + box.width / 2;
    const y = box.y + ON_CARDS;
    await swipe(cx - dir * 80, cx + dir * 80, y);
    const seen = await track(page, 1200);
    // Moved the way the finger went, and only ever further that way while coasting.
    expect(seen[0]! * dir).toBeGreaterThan(5);
    for (let k = 1; k < seen.length; k++) expect((seen[k]! - seen[k - 1]!) * dir).toBeGreaterThanOrEqual(-0.05);
    // Settled, and a swipe is not a tap: nothing picked.
    expect(seen.at(-1)).toBe(seen.at(-2));
    await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);

    // Swiping on reaches the end of the deck and stays there.
    for (let k = 0; k < 6; k++) await swipe(cx - dir * 120, cx + dir * 120, y, 120);
    const end = await track(page, 1000);
    const last = end.at(-1)!;
    for (let k = 1; k < end.length; k++) expect((end[k]! - end[k - 1]!) * dir).toBeGreaterThanOrEqual(-0.05);
    await page.waitForTimeout(300);
    expect(Number(await stage(page).getAttribute("data-rot"))).toBe(last);
    await ctx.close();
  });
}

test("phone: a tap still picks the card under the finger", async ({ browser }) => {
  const { ctx, page } = await phone(browser);
  await openOneCard(page);
  const box = (await stage(page).boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + ON_CARDS);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
  await ctx.close();
});

test("desktop mouse: dragging the fan turns it and picks nothing", async ({ browser }) => {
  const ctx = await newVisitor(browser);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await openOneCard(page);
  const box = (await stage(page).boundingBox())!;
  const cx = box.x + box.width / 2;
  const y = box.y + ON_CARDS;
  await page.mouse.move(cx + 100, y);
  await page.mouse.down();
  await page.mouse.move(cx - 100, y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  expect(Number(await stage(page).getAttribute("data-rot"))).toBeLessThan(-5);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
  await ctx.close();
});
