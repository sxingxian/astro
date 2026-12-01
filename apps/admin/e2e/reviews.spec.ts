import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

// The Reviews page (Plan 5 Part 3, mockup B7).

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => {
  await sql`insert into app_setting (key, value) values ('review_comments_on', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
  await sql.end();
});
test.beforeEach(async ({ page }) => ownIp(page));

/** A reader with two reviews, one of them reported. Returns the reader's id and the reported review's reading id. */
async function seedReviews(tag: string) {
  const reader = await seedPerson({ email: `reader-${tag}-${Date.now()}@example.com` });
  await sql`insert into reader_profile (user_id, display_name, approved_at) values (${reader.id}, ${`Wren ${tag}`}, now())`;
  const writer = await seedPerson({ email: `writer-${tag}-${Date.now()}@example.com` });
  const ids: string[] = [];
  for (const [stars, comment] of [[5, `Lovely ${tag}.`], [1, `Rude words ${tag}.`]] as const) {
    const [r] = await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, reader_id) values (${writer.id}, 'reader', 'one', 'q', 'sgd', 2000, 'ready', 'UTC', '2026-12-01', ${reader.id}) returning id`;
    await sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment) values (${r!.id}, ${reader.id}, ${writer.id}, ${stars}, ${comment})`;
    ids.push(r!.id);
  }
  await sql`update reader_review set report_note = 'Not what happened.', reported_at = now() where paid_reading_id = ${ids[1]!}`;
  return { reader, writer, reported: ids[1]! };
}

test("a moderator sees reported reviews without who wrote them, removes a comment, and can't switch comments off", async ({ page, context, baseURL }) => {
  const s = await seedReviews("m");
  const mod = await seedPerson({ email: `mod-reviews-${Date.now()}@example.com`, role: "moderator", twoStep: true });
  await signInAs(context, baseURL, mod.id);
  await page.goto("/admin/reviews");
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Show comments" })).toBeDisabled();
  await page.getByRole("tab", { name: /Reported/ }).click();
  const item = page.getByRole("listitem").filter({ hasText: "Rude words m." });
  await expect(item).toContainText("Reported by the reader: Not what happened.");
  await expect(page.locator("main")).not.toContainText(s.writer.email);
  await item.getByRole("button", { name: "Remove comment" }).click();
  await expect(item.getByRole("button", { name: "Restore comment" })).toBeVisible();
  const [row] = await sql<{ comment_status: string; stars: number }[]>`select comment_status, stars from reader_review where paid_reading_id = ${s.reported}`;
  expect(row).toEqual({ comment_status: "removed", stars: 1 });
  const [entry] = await sql<{ summary: unknown }[]>`select summary from audit_log where actor_id = ${mod.id} and action = 'review.remove_comment'`;
  expect(entry?.summary).toEqual({ readerId: s.reader.id, stars: 1 });
});

test("an admin switches comments off for everyone; the change is audited", async ({ page, context, baseURL }) => {
  await seedReviews("a");
  const admin = await seedPerson({ email: `admin-reviews-${Date.now()}@example.com`, role: "admin", twoStep: true });
  await signInAs(context, baseURL, admin.id);
  await page.goto("/admin/reviews");
  const sw = page.getByRole("switch", { name: "Show comments" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("New reviews are stars only")).toBeVisible();
  const [v] = await sql<{ value: boolean }[]>`select value from app_setting where key = 'review_comments_on'`;
  expect(v?.value).toBe(false);
  const [entry] = await sql<{ summary: unknown }[]>`select summary from audit_log where actor_id = ${admin.id} and action = 'settings.change'`;
  expect(entry?.summary).toEqual({ setting: "review_comments_on", value: "false" });
});
