import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

// Pricing → Challenge this reading (Plan 5 Part 3, mockup B6).

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => {
  await sql`delete from app_setting where key = 'challenge_mode'`;
  await sql.end();
});
test.beforeEach(async ({ page }) => ownIp(page));

test("the owner sets challenges to Paid with a code; the change is saved and audited, with the Stripe fee advice", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-challenge-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/pricing");
  const box = page.getByRole("region", { name: /Challenge this reading/ });
  await expect(box.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(box).toContainText("Stripe keeps about S$0.50 plus 3.4% of each payment");
  await box.getByRole("radio", { name: "Paid" }).check();
  await box.getByRole("button", { name: "Save", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const [row] = await sql<{ value: string }[]>`select value from app_setting where key = 'challenge_mode'`;
  expect(row?.value).toBe("paid");
  const [entry] = await sql<{ summary: { setting: string; value: string } }[]>`select summary from audit_log where actor_id = ${owner.id} and action = 'settings.change' order by at desc limit 1`;
  expect(entry?.summary).toEqual({ setting: "challenge_mode", value: "paid" });
  await page.reload();
  await expect(box.getByRole("radio", { name: "Paid" })).toBeChecked();
  await expect(box.getByLabel("One card price in SGD")).toBeVisible();
});
