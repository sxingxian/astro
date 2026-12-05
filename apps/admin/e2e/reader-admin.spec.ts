import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => ownIp(page));

/** A reader who can take requests: role, current guidelines, an approved profile (and optionally a change waiting). */
async function seedReader(grantedBy: string, name: string, pending: { bio?: string } = {}) {
  const r = await seedPerson({ email: `${name.toLowerCase()}-${Date.now()}@example.com`, role: "reader", twoStep: true });
  await sql`insert into guideline_acceptance (user_id, version) select ${r.id}, coalesce(max(id), 0) from text_version where kind = 'guidelines' on conflict do nothing`;
  await sql`insert into reader_profile (user_id, display_name, bio, focus, pending_bio, approved_at, approved_by)
    values (${r.id}, ${name}, 'Plain, kind readings.', ${["love"]}, ${pending.bio ?? null}, now(), ${grantedBy})`;
  return r;
}
const monthStart = () => `${new Date().toISOString().slice(0, 7)}-01`;

test("the owner approves a reader's profile change", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-approve-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const name = `Vela${Date.now() % 100000}`;
  await seedReader(owner.id, name, { bio: "Gentle readings about work and home." });
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/readers");
  const card = page.getByRole("region", { name });
  await expect(card).toContainText("Waiting for approval");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card).not.toContainText("Waiting for approval");
  await expect(card).toContainText("Gentle readings about work and home.");
  await page.reload();
  await expect(page.getByRole("region", { name })).toContainText("Gentle readings about work and home.");
});

test("an admin assigns a waiting request to a reader; they can't approve profiles", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-assign-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const admin = await seedPerson({ email: `admin-assign-${Date.now()}@example.com`, role: "admin", twoStep: true });
  const name = `Orin${Date.now() % 100000}`;
  const reader = await seedReader(owner.id, name);
  const person = await seedPerson({ email: `asker-assign-${Date.now()}@example.com` });
  await sql`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day)
    values (${person.id}, 'reader', 'one', 'A private question', 'sgd', 2000, 'queued', 'live', 'Asia/Singapore', ${monthStart()})`;
  await signInAs(context, baseURL, admin.id);
  await page.goto(`/admin/orders?email=${encodeURIComponent(person.email)}`);
  const row = page.getByRole("row", { name: new RegExp(person.email) });
  await expect(row).toContainText("Not taken");
  await expect(page.getByText("A private question")).toHaveCount(0);
  await row.getByRole("button", { name: "Assign" }).click();
  const assign = page.getByRole("dialog", { name: "Assign a reader" });
  await assign.getByLabel("Reader").selectOption({ label: name });
  await assign.getByRole("button", { name: "Assign" }).click();
  await expect(assign).toBeHidden();
  await expect(row).toContainText(name);
  await expect(row).toContainText("With a reader");
  await expect(row.getByRole("button", { name: "Reassign" })).toBeVisible();
  const [db] = await sql<{ reader_id: string; status: string }[]>`select reader_id, status from paid_reading where user_id = ${person.id}`;
  expect(db).toEqual({ reader_id: reader.id, status: "claimed" });

  await page.goto("/admin/readers");
  await expect(page.getByRole("region", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Always check" })).toHaveCount(0);
});

test("the owner marks a reader's month paid with a code; the month arrows stay in the portal", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-pay-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const name = `Lyra${Date.now() % 100000}`;
  const reader = await seedReader(owner.id, name);
  await sql`insert into reader_earning (reader_id, currency, amount_minor, kind, month) values (${reader.id}, 'sgd', 1400, 'earned', ${monthStart()})`;
  await signInAs(context, baseURL, owner.id);
  await page.goto(`/admin/earnings?month=${monthStart()}`);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("1 reading");
  await row.getByRole("button", { name: "Mark paid" }).click();
  const dialog = page.getByRole("dialog", { name: "Mark paid" });
  await dialog.getByLabel("Note (optional)").fill("PayNow ref 123");
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("status")).toContainText(`Marked paid. ${name} has been emailed.`);
  await expect(row).toContainText("PayNow ref 123");
  await expect(row.getByRole("button", { name: "Mark paid" })).toHaveCount(0);
  const [paid] = await sql<{ total_minor: number }[]>`select total_minor from reader_payout where reader_id = ${reader.id}`;
  expect(paid?.total_minor).toBe(1400);

  await page.getByRole("navigation", { name: "Month" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/earnings\?month=\d{4}-\d{2}-01$/);
  // The month before has nothing for this reader, so the table must not keep this month's rows.
  await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
});
