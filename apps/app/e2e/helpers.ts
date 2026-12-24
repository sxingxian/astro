import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { encryptKey } from "@astro/server";
import postgres from "postgres";

export const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });

export const uniqueEmail = (tag: string) => `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
export const PASSWORD = "correct horse battery staple";

/** The newest email sent to `to` through the outbox driver. */
export async function lastMail(to: string, subject?: RegExp) {
  for (let i = 0; i < 40; i++) {
    const rows = await sql<{ subject: string; text: string }[]>`select subject, text from mail_outbox where "to" = ${to} order by created_at desc limit 5`;
    const hit = rows.find((r) => !subject || subject.test(r.subject));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no mail to ${to}`);
}

export const linkIn = (text: string) => {
  const m = /(https?:\/\/\S+)/.exec(text);
  if (!m?.[1]) throw new Error("no link in mail");
  return m[1];
};

export async function signUp(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByLabel(/agree to the/).check();
  await page.getByRole("button", { name: "Create a free account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Signs up and confirms the email; ends signed in on /today. */
export async function signUpVerified(page: Page, email: string, password = PASSWORD) {
  await signUp(page, email, password);
  const mail = await lastMail(email, /confirm/i);
  await page.goto(linkIn(mail.text));
  await expect(page).toHaveURL(/\/today/);
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const randomIp = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;

/**
 * Each test (and each extra browser context) looks like its own visitor, so Better Auth's per-IP limits
 * (3 sign-ups or sign-ins per 10 s) apply per test, as they would per person. Only local wrangler dev
 * lets a client set cf-connecting-ip; in production Cloudflare overwrites it.
 */
export const test = base.extend({
  // Playwright requires the empty object pattern for a fixture with no dependencies.
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => {
    await use({ "cf-connecting-ip": randomIp() });
  }
});

export async function newVisitor(browser: Browser) {
  return browser.newContext({ extraHTTPHeaders: { "cf-connecting-ip": randomIp() } });
}

/** Picks a card from the fan by keyboard: focusing a card turns the fan to show it, Enter picks it. Returns once it's saved. */
export async function pickCard(page: Page, n: number, total: number) {
  const card = page.getByRole("button", { name: `Card ${n} of ${total}`, exact: true });
  await card.focus();
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && /\/(pick|guidance)$/.test(new URL(r.url()).pathname));
  await page.keyboard.press("Enter");
  expect((await saved).ok()).toBe(true);
  await expect(card).toHaveAttribute("aria-pressed", "true");
}

/** Once every card has turned over: on to the reading, the guidance card, or the paid question. */
export const openPicked = (page: Page) => page.getByRole("button", { name: /^(Open your reading|Draw your guidance card|Read its message|Continue)$/ }).click();

/** The active owner's id, creating an owner account if this test database has none. Invites and offers need a sender who may still grant. */
export async function ownerId(): Promise<string> {
  const [o] = await sql<{ user_id: string }[]>`select user_id from staff_role where role = 'owner' and revoked_at is null`;
  if (o) return o.user_id;
  const id = crypto.randomUUID();
  await sql`insert into "user" (id, name, email, email_verified) values (${id}, 'Owner', ${uniqueEmail("owner")}, true)`;
  await sql`insert into staff_role (user_id, role) values (${id}, 'owner')`;
  return id;
}

/** Stage 2 layout rules on the open screen: nothing scrolls sideways, no button label wraps, no button covers text. */
export async function problems(page: Page, width: number): Promise<string[]> {
  return page.evaluate((w) => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > w) out.push(`scrolls sideways (${document.documentElement.scrollWidth}px)`);
    const main = document.getElementById("main");
    if (!main) return [...out, "no main"];
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && el.checkVisibility(); // the last: not inside a closed fold
    };
    // An open modal makes the page behind it inert, so check only inside the modal.
    const scope = main.querySelector("dialog[open]") ?? main;
    const buttons = [...scope.querySelectorAll(".btn-primary, .btn-ghost")].filter(shown);
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      if (r.height > 60) out.push(`button wraps: "${b.textContent?.trim()}" (${Math.round(r.height)}px)`);
    }
    const texts = [...scope.querySelectorAll("p, h1, h2, h3, li > span, label")].filter((el) => shown(el) && !buttons.some((b) => b.contains(el) || el.contains(b)));
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      for (const el of texts) {
        const q = el.getBoundingClientRect();
        const x = Math.min(r.right, q.right) - Math.max(r.left, q.left);
        const y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
        if (x > 2 && y > 2) out.push(`button "${b.textContent?.trim()}" covers "${el.textContent?.trim().slice(0, 40)}"`);
      }
    }
    // Text squeezed to one word per line (the old Today cards on a small phone, "Three / pairs" on desktop).
    for (const el of scope.querySelectorAll("p, h1, h2, h3")) {
      if (!shown(el)) continue;
      if (el.closest(".open-words") && el.tagName === "H1") continue; // a card's name is very large on purpose (Horizon, 24 Dec)
      // A Chinese character counts as a word: Chinese has no spaces between words.
      const words = ((el.textContent ?? "").trim().match(/\p{Script=Han}|[^\s\p{Script=Han}]+/gu) ?? []).length;
      const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
      const lines = Math.round(el.getBoundingClientRect().height / lh);
      if (words >= 2 && lines >= words) out.push(`text squeezed to a word per line: "${el.textContent?.trim().slice(0, 40)}"`);
    }
    return out;
  }, width);
}

const STRIPE_FAKE = "http://127.0.0.1:8798";
const AI_FAKE = "http://127.0.0.1:8799";

/** Paid AI readings ready to sell: three services from three companies, their roles, prices in both currencies, on sale. */
export async function seedPaidSetup({ onSale = true, mode = "live" as "test" | "live" } = {}) {
  await sql`delete from ai_role_slot`;
  await sql`delete from ai_service`;
  await sql`delete from price`;
  const providers = ["anthropic", "openai", "gemini"] as const;
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const [row] = await sql<{ id: string }[]>`insert into ai_service (provider, name, company, model, enabled, last_test_ok, timeout_ms)
      values (${providers[i]!}, ${`Company ${i + 1}`}, ${`Company ${i + 1}`}, ${`model-${i}`}, true, true, 5000) returning id`;
    const box = await encryptKey("0".repeat(64), `key-${i}-0123456789abcdef`, row!.id);
    // Tested just now and passed, as the sweep's retest leaves them: earlier tests' refunds don't keep AI sales stopped.
    await sql`update ai_service set key_ciphertext = ${Buffer.from(box.ciphertext)}, key_iv = ${Buffer.from(box.iv)}, key_last4 = 'cdef', last_test_at = now() where id = ${row!.id}`;
    ids.push(row!.id);
  }
  const roles = ["writer", "checker_1", "checker_2"] as const;
  for (let r = 0; r < 3; r++) for (let pos = 0; pos < 3; pos++) await sql`insert into ai_role_slot (role, position, service_id) values (${roles[r]!}, ${pos}, ${ids[(r + pos) % 3]!})`;
  const amounts: Record<string, number> = {};
  for (const [spread, sgd, usd] of [["one", 400, 300], ["three", 700, 500]] as const) {
    for (const m of ["test", "live"] as const) {
      const tag = m === "test" ? "_test" : "";
      await sql`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('ai_reading', ${spread}, 'sgd', ${m}, ${sgd}, ${`price_sgd_${spread}${tag}`}), ('ai_reading', ${spread}, 'usd', ${m}, ${usd}, ${`price_usd_${spread}${tag}`})`;
      Object.assign(amounts, { [`price_sgd_${spread}${tag}`]: sgd, [`price_usd_${spread}${tag}`]: usd });
    }
  }
  await sql`insert into app_setting (key, value) values ('ai_reading_on_sale', ${JSON.stringify(onSale)}::jsonb) on conflict (key) do update set value = excluded.value`;
  await sql`insert into app_setting (key, value) values ('stripe_mode', ${JSON.stringify(mode)}::jsonb) on conflict (key) do update set value = excluded.value`;
  await fetch(`${STRIPE_FAKE}/v1/test/amounts`, { method: "POST", body: JSON.stringify(amounts) });
  await aiMode("pass");
}

/** How the stand-in AI checkers answer next. */
export async function aiMode(mode: "pass" | "flag_once" | "flag_always" | "decline") {
  await fetch(`${AI_FAKE}/mode`, { method: "POST", body: JSON.stringify({ mode }) });
}

/** Reader readings on sale: reader prices in both modes and currencies (synced on the stand-in Stripe). */
export async function seedReaderSetup({ onSale = true } = {}) {
  await sql`delete from price where product = 'reader_reading'`;
  const amounts: Record<string, number> = {};
  for (const [spread, sgd, usd] of [["one", 2000, 1500], ["three", 3500, 2500]] as const)
    for (const m of ["test", "live"] as const) {
      const tag = m === "test" ? "_test" : "";
      await sql`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('reader_reading', ${spread}, 'sgd', ${m}, ${sgd}, ${`price_sgd_reader_${spread}${tag}`}), ('reader_reading', ${spread}, 'usd', ${m}, ${usd}, ${`price_usd_reader_${spread}${tag}`})`;
      Object.assign(amounts, { [`price_sgd_reader_${spread}${tag}`]: sgd, [`price_usd_reader_${spread}${tag}`]: usd });
    }
  await sql`insert into app_setting (key, value) values ('reader_reading_on_sale', ${JSON.stringify(onSale)}::jsonb) on conflict (key) do update set value = excluded.value`;
  // Earlier tests' readers stop taking requests, so each test sees only its own.
  await sql`update reader_profile set taking_requests = false`;
  await fetch(`${STRIPE_FAKE}/v1/test/amounts`, { method: "POST", body: JSON.stringify(amounts) });
}

/** A signed-in reader in their own browser context: approved profile, taking requests, guidelines accepted. */
export async function readerAccount(browser: Browser, name: string, { locked = false } = {}) {
  const context = await newVisitor(browser);
  const page = await context.newPage();
  const email = uniqueEmail(`reader-${name.toLowerCase()}`);
  await signUpVerified(page, email);
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  const owner = await ownerId();
  await sql`insert into reader_role (user_id, granted_by) values (${u!.id}, ${owner})`;
  await sql`insert into guideline_acceptance (user_id, version) select ${u!.id}, coalesce(max(id), 0) from text_version where kind = 'guidelines'`;
  await sql`insert into reader_profile (user_id, display_name, bio, focus, approved_at, approved_by, taking_requests, check_locked)
    values (${u!.id}, ${name}, 'Plain, kind readings.', ${["love", "career"]}, now(), ${owner}, true, ${locked})`;
  return { context, page, email, id: u!.id };
}

/** Runs the 5-minute sweep now: marks it due, then any paid activity (opening a paid reading) starts it. */
export async function sweepNow(page: Page, readingId: string) {
  await sql`update sweep_lease set next_at = now() - interval '2 minutes'`;
  await page.request.get(`/api/ask/${readingId}`);
}
