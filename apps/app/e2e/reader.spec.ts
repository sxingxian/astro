import { expect, type Page } from "@playwright/test";
import { pickCard, problems, readerAccount, seedPaidSetup, seedReaderSetup, signUpVerified, sql, sweepNow, test, uniqueEmail } from "./helpers";

// Readings by a real reader, end to end on the local stack: the person asks and pays, the reader works the Desk.

test.setTimeout(180_000);
test.beforeEach(async () => {
  await seedPaidSetup();
  await seedReaderSetup();
});

const REPLY = ["The Star asks you to trust the pull you feel.", "The Two of Cups says the people there matter.", "The Chariot reversed: go at your own pace."];
const CLOSING = "What would a good first month look like?";

/** Asks a real reader (one by name, or any) and pays; with "I'll pick", picks one card. Returns the reading id. */
async function askReader(page: Page, question: string, { reader, readerPicks = false }: { reader?: string; readerPicks?: boolean } = {}) {
  await page.goto("/ask");
  await page.getByLabel("Your question").fill(question);
  await page.getByText("A real reader", { exact: true }).click();
  if (reader) await page.getByRole("button", { name: new RegExp(`^${reader}`) }).click();
  await page.getByText(readerPicks ? "My reader picks" : "I'll pick", { exact: true }).click();
  await page.getByRole("radio", { name: /One card/ }).click();
  await page.getByRole("button", { name: readerPicks ? /^Pay [^a-z]+$/ : /^Pay .+ and pick cards$/ }).click();
  if (!readerPicks) {
    await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}\/pick$/, { timeout: 30_000 });
    await pickCard(page, 12, 78);
    await page.getByRole("button", { name: /Turn the card|Turn your card/ }).click();
  }
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  return page.url().split("/").pop()!;
}

test("the landing page's links open Ask with AI or a real reader already chosen", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("ask-kind"));
  const choice = (name: RegExp) => page.getByRole("radio", { name });
  await page.goto("/ask?kind=reader");
  await expect(choice(/^A real reader/)).toBeChecked();
  await page.goto("/ask?kind=ai");
  await expect(choice(/^AI reading/)).toBeChecked();
  // Anything else leaves the form as it was.
  await page.goto("/ask?kind=other");
  await expect(choice(/^AI reading/)).toBeChecked();
});

async function writeAndSend(page: Page, paragraphs: string[]) {
  for (let i = 0; i < paragraphs.length; i++) await page.locator(`#p${i}`).fill(paragraphs[i]!);
  await page.getByLabel("Closing line").fill(CLOSING);
  const check = page.getByRole("checkbox", { name: "Check with AI" });
  if (await check.isChecked()) await check.uncheck();
  await page.getByRole("button", { name: "Send reading" }).click();
  await expect(page).toHaveURL(/\/desk$/, { timeout: 15_000 });
}

test("ask a chosen reader, they accept, write, and the person reads it and asks a follow-up", async ({ page, browser }) => {
  const luna = await readerAccount(browser, "Luna");
  await signUpVerified(page, uniqueEmail("ask-reader"));
  const id = await askReader(page, "Should I take the new role?", { reader: "Luna" });
  await expect(page.getByText("Waiting for Luna to accept")).toBeVisible();
  await expect(page.getByRole("button", { name: /Cancel and refund/ })).toBeVisible();

  await luna.page.goto("/desk");
  await expect(luna.page.getByRole("heading", { name: "Offered to you" })).toBeVisible();
  await luna.page.getByRole("button", { name: "Accept" }).click();
  await expect(luna.page).toHaveURL(new RegExp(`/desk/${id}$`));
  await expect(luna.page.getByText("“Should I take the new role?”")).toBeVisible();
  await writeAndSend(luna.page, [REPLY[0]!]);

  await page.reload();
  await expect(page.getByText(REPLY[0]!)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Read by Luna/)).toBeVisible();
  await page.getByLabel("Your follow-up").fill("What should I do first?");
  await page.getByRole("button", { name: "Send follow-up" }).click();
  await expect(page.getByText("Waiting for Luna's answer. We'll email you when it's here.")).toBeVisible();

  await luna.page.goto(`/desk/${id}`);
  await expect(luna.page.getByText("What should I do first?")).toBeVisible();
  await luna.page.getByLabel("Your answer").fill("Start with one honest conversation this week.");
  const check = luna.page.getByRole("checkbox", { name: "Check with AI" });
  if (await check.isChecked()) await check.uncheck();
  await luna.page.getByRole("button", { name: "Send answer" }).click();

  await page.reload();
  await expect(page.getByText("Start with one honest conversation this week.")).toBeVisible({ timeout: 15_000 });
  const [e] = await sql<{ amount_minor: number }[]>`select amount_minor from reader_earning where reading_id = ${id}`;
  // 60% of the one-card reader price (US$15.00 locally, where there's no country: 900; S$20.00 would be 1200).
  expect([900, 1200]).toContain(e?.amount_minor);
  await luna.context.close();
});

test("the chosen reader passes; another reader claims it from the queue", async ({ page, browser }) => {
  const sol = await readerAccount(browser, "Sol");
  const nova = await readerAccount(browser, "Nova");
  await signUpVerified(page, uniqueEmail("ask-pass"));
  const id = await askReader(page, "Where is my energy best spent?", { reader: "Sol" });
  await sol.page.goto("/desk");
  await sol.page.getByRole("button", { name: "Pass" }).click();
  await expect(sol.page.getByRole("heading", { name: "Offered to you" })).toBeHidden();

  await nova.page.goto("/desk");
  await expect(nova.page.getByText("The question shows once you claim it.")).toBeVisible();
  await expect(nova.page.getByText("Where is my energy best spent?")).toBeHidden();
  await nova.page.getByRole("button", { name: "Claim" }).first().click();
  await expect(nova.page).toHaveURL(new RegExp(`/desk/${id}$`));
  await expect(nova.page.getByText("“Where is my energy best spent?”")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Taken by Nova")).toBeVisible();
  await sol.context.close();
  await nova.context.close();
});

test("the reader picks with their own deck, and Verify says so", async ({ page, browser }) => {
  const ash = await readerAccount(browser, "Ash");
  await signUpVerified(page, uniqueEmail("ask-own"));
  const id = await askReader(page, "What does this year ask of me?", { reader: "Ash", readerPicks: true });
  await ash.page.goto("/desk");
  await ash.page.getByRole("button", { name: "Accept" }).click();
  await ash.page.getByRole("radio", { name: "My own deck" }).click();
  await ash.page.getByRole("button", { name: "Choose the card" }).click();
  await ash.page.getByLabel("Search cards").fill("star");
  await ash.page.getByRole("button", { name: "The Star", exact: true }).click();
  await ash.page.getByRole("button", { name: "Use this card" }).click();
  await ash.page.getByRole("button", { name: "Use these cards and start writing" }).click();
  await expect(ash.page.getByText(/Astro's meaning/).first()).toBeVisible();
  await writeAndSend(ash.page, ["The Star: keep faith in the slow work."]);

  await page.reload();
  await expect(page.getByText("Drawn by Ash from their own deck. Astro can't verify a physical draw.")).toBeVisible({ timeout: 30_000 });
  const [r] = await sql<{ draw_session_id: string }[]>`select draw_session_id from paid_reading where id = ${id}`;
  await page.goto(`/reading/${r!.draw_session_id}/verify`);
  await expect(page.getByText("Drawn by Ash from their own deck. Astro can't verify a physical draw.")).toBeVisible();
  await ash.context.close();
});

test("a hold runs out, goes back once, then refunds", async ({ page, browser }) => {
  const wren = await readerAccount(browser, "Wren");
  await signUpVerified(page, uniqueEmail("ask-hold"));
  const id = await askReader(page, "Will the move go smoothly?");
  await wren.page.goto("/desk");
  await wren.page.getByRole("button", { name: "Claim" }).first().click();
  await expect(wren.page).toHaveURL(new RegExp(`/desk/${id}$`));

  const status = async () => (await sql<{ status: string; misses: number; refund_reason: string | null }[]>`select status, misses, refund_reason from paid_reading where id = ${id}`)[0]!;
  await sql`update paid_reading set hold_until = now() - interval '1 minute' where id = ${id}`;
  await sweepNow(page, id);
  await expect.poll(async () => (await status()).status, { timeout: 30_000 }).toBe("queued");
  expect((await status()).misses).toBe(1);

  await wren.page.goto("/desk");
  await wren.page.getByRole("button", { name: "Claim" }).first().click();
  await expect(wren.page).toHaveURL(new RegExp(`/desk/${id}$`));
  await sql`update paid_reading set hold_until = now() - interval '1 minute' where id = ${id}`;
  await sweepNow(page, id);
  await expect.poll(async () => (await status()).status, { timeout: 30_000 }).toMatch(/refunding|refunded/);
  await page.goto(`/ask/${id}`);
  await expect(page.getByText("None of our readers could finish your reading in time, so we let go of the hold on your card. Nothing was taken.")).toBeVisible({ timeout: 30_000 });
  await wren.context.close();
});

test("cancel while waiting refunds the person", async ({ page, browser }) => {
  const kai = await readerAccount(browser, "Kai");
  await signUpVerified(page, uniqueEmail("ask-cancel"));
  const id = await askReader(page, "Is now the time to rest?", { reader: "Kai" });
  await page.getByRole("button", { name: /Cancel and refund/ }).click();
  await expect(page.getByText("You cancelled before a reader took it, so we let go of the hold on your card. Nothing was taken.")).toBeVisible({ timeout: 30_000 });
  const [r] = await sql<{ refund_reason: string }[]>`select refund_reason from paid_reading where id = ${id}`;
  expect(r?.refund_reason).toBe("cancelled");
  await kai.page.goto("/desk");
  await expect(kai.page.getByRole("heading", { name: "Offered to you" })).toBeHidden();
  await kai.context.close();
});

test("every reader screen passes the layout rules at 360 and 1280", async ({ page, browser }) => {
  const iris = await readerAccount(browser, "Iris");
  await signUpVerified(page, uniqueEmail("layout-reader-reading"));
  const id = await askReader(page, "How do I keep going when it's slow?", { reader: "Iris" });
  const found: string[] = [];
  const check = async (p: Page, path: string, ready: () => Promise<unknown>) => {
    for (const width of [360, 1280]) {
      await p.setViewportSize({ width, height: 900 });
      await p.goto(path);
      await ready();
      for (const issue of await problems(p, width)) found.push(`${path} at ${width}: ${issue}`);
    }
  };
  await check(page, "/ask", async () => {
    await page.getByRole("region", { name: "What would you like to ask?" }).getByText("A real reader", { exact: true }).click();
    await expect(page.getByText("Who picks the cards?")).toBeVisible();
  });
  await check(page, `/ask/${id}`, () => expect(page.getByText("Waiting for Iris to accept")).toBeVisible());
  await check(iris.page, "/desk", () => expect(iris.page.getByRole("heading", { name: "Offered to you" })).toBeVisible());
  await iris.page.goto("/desk");
  await iris.page.getByRole("button", { name: "Accept" }).click();
  await check(iris.page, `/desk/${id}`, () => expect(iris.page.getByRole("button", { name: "Send reading" })).toBeVisible());
  await check(iris.page, "/desk/earnings", () => expect(iris.page.getByRole("heading", { name: "Earnings" })).toBeVisible());
  await check(iris.page, "/desk/profile", () => expect(iris.page.getByRole("heading", { name: "Your reader profile" })).toBeVisible());
  await iris.page.goto(`/desk/${id}`);
  await writeAndSend(iris.page, ["Slow is still moving."]);
  await check(page, `/ask/${id}`, () => expect(page.getByText("Slow is still moving.")).toBeVisible({ timeout: 30_000 }));
  expect(found).toEqual([]);
  await iris.context.close();
});
