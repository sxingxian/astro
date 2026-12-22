import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

// Portal → Numbers (Numbers Part B3, board N8) and the Daily passes in Orders.

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => ownIp(page));

test("the owner drafts, previews and publishes Numbers points with a code; admins don't see the page", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-numbers-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/numbers");
  await expect(page.getByRole("heading", { level: 1, name: "Numbers" })).toBeVisible();
  const before = (await sql<{ n: number }[]>`select coalesce(max(version), 0)::int as n from numbers_weights where published_at is not null`)[0]!.n;
  // Start from what's live, so a re-run is never blocked by an earlier draft.
  await sql`delete from numbers_weights where published_at is null`;
  await page.reload();

  const lifePath = page.getByLabel("Life Path, draft points");
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("heading", { name: /^Live/ })).toBeVisible();
  await expect(preview).toContainText("Number of the day");
  // The pattern workings for the test birth date and day: only here, never in the app.
  await preview.getByLabel("Date of birth").fill("1990-05-14");
  await preview.getByLabel("Day", { exact: true }).fill("2026-12-20");
  await expect(preview.getByRole("heading", { name: "Pattern workings · 1990-05-14 · 2026-12-20" })).toBeVisible();
  await expect(preview.getByLabel(/The 12 digits folded to 4/)).toContainText("1 4 0 5 1 9 9 0 2 0 1 2");
  await expect(preview.getByLabel(/Birth day and month 1405 as a triangle/)).toContainText("5 4 5");
  // Each starting number's +5 mirror, 9-complement and triangle heart, then the 12-digit triangle.
  for (const n of ["6950", "8594", "4998", "6445", "8009", "8875", "7567", "7987", "1347", "1091"]) await expect(preview.getByText(n, { exact: true })).toBeVisible();
  const methods = page.getByRole("region", { name: "Pattern methods · last 4 weeks" });
  await expect(methods.getByRole("row")).toHaveCount(5);
  await expect(methods.getByRole("button", { name: "Copy suggestions to the draft" })).toBeVisible();
  const next = Number(await lifePath.inputValue()) === 5 ? "4" : "5";
  await lifePath.fill(next);
  await page.getByLabel("Cantonese sound of 4, draft points").first().fill("9");
  await expect(page.getByText("Every point must be a whole number from -5 to 5; Your taste, the pattern points and Learning from 0 to 5.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await page.getByLabel("Cantonese sound of 4, draft points").first().fill("-2");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`draft v${before + 1}`) })).toBeVisible();

  await page.getByRole("button", { name: `Publish v${before + 1}` }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Publish" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: new RegExp(`Live v${before + 1}$`) })).toBeVisible();
  await expect(page.getByRole("region", { name: "History" }).getByText(`v${before + 1}`, { exact: true })).toBeVisible();

  const [entry] = await sql<{ summary: { version: number; changes: string } }[]>`select summary from audit_log where actor_id = ${owner.id} and action = 'numbers.publish' order by at desc limit 1`;
  expect(entry?.summary.version).toBe(before + 1);
  expect(entry?.summary.changes).toContain(`personal lifePath`);
  expect(entry?.summary.changes).toContain(`personal sound 4 -3 → -2`);

  const admin = await seedPerson({ email: `admin-numbers-${Date.now()}@example.com`, role: "admin", twoStep: true });
  await signInAs(context, baseURL, admin.id);
  await page.goto("/admin/orders");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Numbers" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Daily passes" })).toBeVisible();
  await page.goto("/admin/numbers");
  await expect(page.getByRole("heading", { level: 1, name: "Numbers" })).toHaveCount(0);
});
