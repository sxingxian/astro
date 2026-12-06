import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => ownIp(page));

test("a refunded AI reading shows each failed try in a popup, never the reading", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-fails-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const person = await seedPerson({ email: `asker-fails-${Date.now()}@example.com` });
  const failures = [
    { at: new Date().toISOString(), step: "write", company: "Google", failure: "server", error: "503 The model is overloaded." },
    { at: new Date().toISOString(), step: "write", company: "Google", failure: "unusable", error: "The reply wasn't in the shape asked for (it may have run out of room)." }
  ];
  await sql`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, refund_reason, stripe_mode, time_zone, local_day, failures, held)
    values (${person.id}, 'ai', 'one', 'A private question', 'sgd', 700, 'refunded', 'no_service', 'test', 'Asia/Singapore', ${new Date().toISOString().slice(0, 10)}, ${sql.json(failures)}, true)`;
  await signInAs(context, baseURL, owner.id);
  await page.goto(`/admin/orders?email=${encodeURIComponent(person.email)}`);
  const row = page.getByRole("row", { name: new RegExp(person.email) });
  await expect(row).toContainText("No AI service");
  await expect(row).toContainText("Not charged: hold let go"); // the card was only held, so nothing was taken
  await row.getByRole("button", { name: "2 failed AI tries" }).click();
  const popup = page.getByRole("dialog", { name: "Failed AI tries" });
  await expect(popup).toContainText("Busy or down · Google");
  await expect(popup).toContainText("503 The model is overloaded.");
  await expect(popup).toContainText("Reply not usable · Google");
  await expect(page.getByText("A private question")).toHaveCount(0);
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();
});

test("AI settings say when a tested service later failed in a paid reading", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-svcfail-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const name = `Flaky ${Date.now()}`;
  await sql`insert into ai_service (provider, name, company, model, enabled, last_test_at, last_test_ok, last_error, last_error_at)
    values ('workers_ai', ${name}, 'Z.ai', '@cf/zai-org/glm-4.7-flash', true, now() - interval '1 hour', true, 'timeout: No answer within 60 s', now())`;
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/ai");
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("No answer");
  await expect(row).toContainText("Failed in a paid reading");
  await row.getByText("Details").click();
  await expect(row).toContainText("No answer within 60 s");
});

test("AI settings show today's spend against the cap, and each service's prices are edited in its form", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-spend-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await sql`insert into app_setting (key, value) values ('ai_daily_cap_usd', '20'::jsonb) on conflict (key) do update set value = excluded.value`;
  await sql`insert into ai_spend (day, micro_usd) values (${new Date().toISOString().slice(0, 10)}, 1240000) on conflict (day) do update set micro_usd = excluded.micro_usd, alerted_at = null`;
  const name = `Priced ${Date.now()}`;
  await sql`insert into ai_service (provider, name, company, model, enabled, price_in_micro, price_out_micro) values ('workers_ai', ${name}, 'Z.ai', '@cf/zai-org/glm-4.7-flash', true, 150000, 600000)`;
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/ai");
  await expect(page.getByText("Spent today (UTC)")).toBeVisible();
  await expect(page.getByText("$1.24")).toBeVisible();
  await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: /Edit/ }).click();
  await expect(page.getByLabel("Price in (USD per 1M tokens)")).toHaveValue("0.15");
  await expect(page.getByLabel("Price out (USD per 1M tokens)")).toHaveValue("0.6");
});
