import { expect, type Page } from "@playwright/test";
import { aiMode, pickCard, problems, seedPaidSetup, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Paid AI readings end to end, against the local stack's stand-in Stripe and AI gateway (apps/api/scripts/local-stack.ts).

test.setTimeout(120_000);
test.beforeEach(async () => {
  await seedPaidSetup();
});

async function ask(page: Page, question: string, spread: "One card" | "Three pairs" = "Three pairs") {
  await page.goto("/ask");
  await page.getByLabel("Your question").fill(question);
  await page.getByRole("radio", { name: new RegExp(spread) }).click();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();
}

/** Pays on the stand-in Stripe (opening its page pays), then picks three pairs. */
async function payAndPickThree(page: Page) {
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  for (const n of [2, 9, 17]) await pickCard(page, n, 22);
  await page.getByRole("button", { name: "Next: choose clarifiers" }).click();
  for (const n of [5, 30, 44]) await pickCard(page, n, 56);
  await page.getByRole("button", { name: "Turn all six cards" }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/);
}

test("pay, pick three pairs, watch it being checked, read it in the journal", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask"));
  await ask(page, "What should I focus on this month?");
  await payAndPickThree(page);
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("What would you do if you trusted yourself a little more?")).toBeVisible();
  await expect(page.getByText("What should I focus on this month?")).toBeVisible();
  // The cards are drawn as the free readings draw them (numeral, symbol, name), not as blank name tiles.
  await expect(page.locator(".card-face")).toHaveCount(3);
  await expect(page.locator(".card-face svg")).toHaveCount(3);
  const readingUrl = new URL(page.url()).pathname;
  // Delivered, so the card held at checkout has now been charged.
  await expect.poll(async () => (await sql<{ c: Date | null }[]>`select captured_at as c from paid_reading where id = ${readingUrl.split("/").pop()!}`)[0]?.c ?? null, { timeout: 15_000 }).not.toBeNull();
  // Checking the shuffle leads back to this reading, not to the draw.
  await page.getByRole("link", { name: "Verify the shuffle" }).click();
  await expect(page).toHaveURL(/\/verify\?from=/);
  await expect(page.locator("a", { hasText: "Back to the reading" })).toHaveAttribute("href", readingUrl);
  await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", readingUrl);
  // The question was paid for, so a new Ask starts empty.
  await page.goto("/ask");
  await expect(page.getByLabel("Your question")).toHaveValue("");

  await page.goto("/journal?filter=paid");
  const item = page.getByRole("link", { name: /What should I focus on this month\?/ });
  await expect(item).toContainText("AI reading");
  await expect(item).toContainText("Ready");
});

test("a flagged reading is revised once and then shown", async ({ page }) => {
  await aiMode("flag_once");
  await signUpVerified(page, uniqueEmail("ask-flag"));
  await ask(page, "How can I make peace with a change at work?");
  await payAndPickThree(page);
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  const [row] = await sql<{ revised: boolean }[]>`select revised from paid_reading where question = 'How can I make peace with a change at work?'`;
  expect(row?.revised).toBe(true);
});

test("a reading that still fails after revising is refunded, with the reason and Ask again", async ({ page }) => {
  await aiMode("flag_always");
  await signUpVerified(page, uniqueEmail("ask-refund"));
  await ask(page, "What is this season teaching me?");
  await payAndPickThree(page);
  // The card was only held, so a failed reading lets the hold go: not a refund, nothing taken.
  await expect(page.getByRole("heading", { name: "You weren't charged" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/let go of the hold on your card/)).toBeVisible();
  await page.getByRole("link", { name: "Ask again" }).click();
  await expect(page).toHaveURL(/\/ask$/);
});

test("cancelling on Stripe returns to Ask with the question kept and nothing charged", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-cancel"));
  // Stop the stand-in's page from paying: rewrite the checkout address to its cancel link.
  await page.route("http://127.0.0.1:8798/pay/**", (route) => route.continue({ url: `${route.request().url()}?cancel=1` }));
  await ask(page, "Where should I put my energy next?");
  await expect(page).toHaveURL(/\/ask\?cancelled=1$/);
  await expect(page.getByText(/Payment cancelled/).filter({ visible: true })).toBeVisible();
  await expect(page.getByLabel("Your question")).toHaveValue("Where should I put my energy next?");
  const [row] = await sql<{ status: string }[]>`select status from paid_reading where question = 'Where should I put my energy next?'`;
  expect(row?.status).toBe("awaiting_payment");
});

test("a question sent to checkout is gone when Ask opens again, even before its reading is opened", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-sent"));
  // Stay on the stand-in's page (as if paying on Stripe), never coming back through the reading.
  await page.route("http://127.0.0.1:8798/pay/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>Stripe</p>" }));
  await ask(page, "What am I not seeing at work?");
  await expect(page).toHaveURL(/127\.0\.0\.1:8798\/pay\//);
  await page.goto("/ask");
  await expect(page.getByLabel("Your question")).toHaveValue("");
  await expect(page.getByRole("radio", { name: /Three pairs/ })).toBeChecked(); // the spread choice stays
});

test("a question that needs support shows support links and never reaches Stripe", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-support"));
  const toStripe: string[] = [];
  page.on("request", (r) => r.url().startsWith("http://127.0.0.1:8798") && toStripe.push(r.url()));
  await ask(page, "I have chest pain, will I be ok?");
  await expect(page.getByRole("heading", { name: /We can't read on this/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Find a helpline/ })).toBeVisible();
  await expect(page.getByText(/1767/).filter({ visible: true })).toBeVisible();
  expect(toStripe).toEqual([]);
  expect(await sql`select 1 from paid_reading where question = 'I have chest pain, will I be ok?'`).toHaveLength(0);
});

test("after the daily limit, Ask says when it opens again", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-limit"));
  await sql`insert into app_setting (key, value) values ('ai_per_person_per_day', '0'::jsonb) on conflict (key) do update set value = excluded.value`;
  try {
    await page.goto("/ask");
    await expect(page.getByRole("heading", { name: "That's 0 questions today" })).toBeVisible();
    await expect(page.getByText(/You can ask again from/).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
  } finally {
    await sql`delete from app_setting where key = 'ai_per_person_per_day'`;
  }
});

test("desktop Ask and reading use the side menu and two columns, and every paid screen passes the layout rules", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-desk"));
  await ask(page, "What do I need to hear today?", "One card");
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  await pickCard(page, 4, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page.getByText("Your path asks for patience.")).toBeVisible({ timeout: 60_000 });
  const ready = page.url();

  await aiMode("flag_always");
  await ask(page, "What is asking for my attention?", "One card");
  await expect(page).toHaveURL(/\/pick$/, { timeout: 30_000 });
  await pickCard(page, 6, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await expect(page.getByRole("heading", { name: /refund|weren't charged/i })).toBeVisible({ timeout: 60_000 });
  const refunded = page.url();

  const found: string[] = [];
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/ask", ready, refunded]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      for (const p of await problems(page, width)) found.push(`${path} at ${width}: ${p}`);
    }
  }
  expect(found).toEqual([]);

  // Desktop: the side menu is the navigation, and Ask lays its form and summary side by side.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/ask");
  await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "App" })).toBeHidden();
  const [form, summary] = await Promise.all([page.getByRole("region", { name: "What would you like to ask?" }).boundingBox(), page.getByText("Your reading", { exact: true }).boundingBox()]);
  expect(form && summary && summary.x > form.x + form.width - 1).toBe(true);
});

test("in Stripe test mode only staff can buy, and they're told to use a test card", async ({ page }) => {
  await seedPaidSetup({ mode: "test" });
  const email = uniqueEmail("ask-testmode");
  await signUpVerified(page, email);
  await page.goto("/ask");
  await page.getByLabel("Your question").fill("What should I notice this week?");
  await expect(page.getByRole("heading", { name: "AI readings are paused" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Why it's paused" })).toHaveCount(0); // customers aren't told why

  await sql`insert into staff_role (user_id, role) select id, 'moderator' from "user" where email = ${email}`;
  await page.reload();
  await expect(page.getByText(/Test mode: only staff can buy/).filter({ visible: true })).toBeVisible();
  await page.getByLabel("Your question").fill("What should I notice this week?");
  await page.getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("button", { name: /^Pay .* and pick cards$/ }).click();
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
  const [row] = await sql<{ stripe_mode: string }[]>`select stripe_mode from paid_reading where question = 'What should I notice this week?'`;
  expect(row?.stripe_mode).toBe("test");
});


test("a paused real-reader option says so, and staff see what's missing", async ({ page }) => {
  await seedPaidSetup({ mode: "test" });
  const email = uniqueEmail("ask-why");
  await signUpVerified(page, email);
  await sql`insert into staff_role (user_id, role) select id, 'moderator' from "user" where email = ${email}`;
  await page.goto("/ask");
  await page.getByRole("region", { name: "What would you like to ask?" }).getByText("A real reader", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Real readers aren't taking requests yet" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI readings are paused" })).toHaveCount(0);
  const why = page.getByRole("region", { name: "Why it's paused" }).filter({ visible: true });
  await expect(why).toContainText("Stripe mode: Test");
  await expect(why.getByRole("listitem").filter({ hasText: "An approved reader taking requests (not you)" })).toContainText("Missing:");
  await expect(why).toContainText("Portal → Readers");
  await page.locator("main").screenshot({ path: "/tmp/ask-why.png" });
});
