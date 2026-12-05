import { expect, type Page } from "@playwright/test";
import { pickCard, problems, signUpVerified, sql, test, uniqueEmail } from "./helpers";

// Plan 5 Part 4a: every screen in Chinese. No English is left outside an allow-list (names, codes, the person's own
// email, legal text shown in English by design), the layout rules still pass at 360 and 1280 px, and the language
// switch changes every screen at once.

test.setTimeout(300_000);

// English that may appear on a Chinese screen: Astro's name, AI, card codes and things people type.
// Device and browser names on Account are product names; "US" is the US$ before a price.
const ALLOWED = new Set(["Astro", "AI", "TA", "QQ", "SOS", "PNG", "CSV", "PDF", "JSON", "DELETE", "Stripe", "Medieval", "Feathers", "Midnight", "Poetry", "Studio", "English", "Hannah", "Mei", "Chrome", "Safari", "Firefox", "Edge", "Windows", "Mac", "iPhone", "iPad", "Android", "Linux", "US"]);

/** English words in what the page shows or says to screen readers, outside English-by-design blocks. */
async function english(page: Page, email?: string): Promise<string[]> {
  const words = await page.evaluate(() => {
    const out: string[] = [];
    // English by design (legal text), and codes that are never translated (fingerprints, salts, file names).
    const skip = (el: Element | null) => !!el?.closest('[lang="en-GB"], [lang="en"], [translate="no"], code, pre, script, style, svg, noscript');
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || skip(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0 && !el.closest(".sr-only")) continue;
      out.push(n.textContent ?? "");
    }
    for (const el of document.querySelectorAll("[aria-label], [placeholder], [title], img[alt]")) {
      if (skip(el)) continue;
      for (const a of ["aria-label", "placeholder", "title", "alt"]) out.push(el.getAttribute(a) ?? "");
    }
    out.push(document.title);
    return out.join(" \n ");
  });
  const text = (email ? words.replaceAll(email, " ") : words).replace(/astro-data-[\d-]+\.json/g, " ");
  return [...new Set((text.replace(/[\w.+-]+@[\w.-]+/g, " ").match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !ALLOWED.has(w) && !/^[IVX]+$/.test(w)))];
}

async function crawl(pages: [Page, string][], email?: string) {
  const found: string[] = [];
  for (const width of [360, 1280]) {
    for (const [pg, path] of pages) {
      await pg.setViewportSize({ width, height: 800 });
      await pg.goto(path);
      await pg.waitForLoadState("networkidle");
      await expect(pg.locator("main [aria-busy]")).toHaveCount(0);
      expect(await pg.evaluate(() => document.documentElement.lang)).toBe("zh-Hans");
      for (const p of await problems(pg, width)) found.push(`${path} at ${width}: ${p}`);
      if (width === 360) for (const w of await english(pg, email)) found.push(`${path}: English "${w}"`);
    }
  }
  return found;
}

test("a member and a guest see every screen in Chinese", async ({ page, browser, baseURL }) => {
  const email = uniqueEmail("zh");
  await signUpVerified(page, email);
  await page.goto("/draw/one");
  await pickCard(page, 20, 78);
  await page.getByRole("button", { name: "Turn the card" }).click();
  await page.waitForURL(/\/reading\//);
  const reading = new URL(page.url()).pathname;
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  const at = new Date(Date.now() - 8 * 86_400_000);
  const [s] = await sql<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, created_at, completed_at)
    values (${u!.id}, 'one', ${at.toISOString().slice(0, 10)}, 'UTC', 'complete', ${at}, ${at}) returning id`;
  await sql`insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks)
    values (${s!.id}, 'single', ${["the-hierophant"]}::text[], ${["upright"]}::text[], '00', ${"0".repeat(32)}, ${[0]}::int[])`;

  // A draw from their own deck, with a question and a note.
  const own = await page.request.post("/api/own", { headers: { origin: baseURL ?? "" }, data: { spread: "three", positions: ["the-sun", "ten-of-cups", "the-moon", "two-of-wands", "the-star", "ace-of-swords"].map((card, i) => ({ card, reversed: i === 3 })), question: "我该关注什么？", note: "感觉很准。" } });
  expect(own.ok()).toBe(true);
  const ownId = ((await own.json()) as { id: string }).id;

  // The switch on Account: saves, reloads, and the account stays Chinese.
  await page.goto("/account");
  await page.getByRole("button", { name: "中文" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  const [saved] = await sql<{ locale: string }[]>`select locale from "user" where id = ${u!.id}`;
  expect(saved!.locale).toBe("zh");

  const guestContext = await browser.newContext();
  await guestContext.addCookies([{ name: "astro-locale", value: "zh", url: baseURL ?? "http://127.0.0.1:8792" }]);
  const guest = await guestContext.newPage();
  const found = await crawl(
    [
      ...["/today", "/journal", "/journal/patterns", "/account", reading, `${reading}/verify`, `/check-in/${s!.id}`, "/ask", "/promise", "/terms", "/reader-guidelines", "/draw/three", "/own/new", `/own/${ownId}`, `/own/${ownId}/ask`, "/no-such-page"].map((p) => [page, p] as [Page, string]),
      ...["/today", "/ask", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/two-step", "/draw/one", "/privacy", "/invite", "/offer", "/maintenance"].map((p) => [guest, p] as [Page, string])
    ],
    email
  );
  expect(found).toEqual([]);

  // Legal pages: English text under the Chinese note.
  await page.goto("/terms");
  await expect(page.getByRole("note")).toContainText("以下条款以英文版本为准");

  // Back to English: every screen changes again.
  await page.goto("/account");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
  await page.goto("/journal");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText(/[一-鿿]/);
});

test("a reader's screens in Chinese", async ({ page, baseURL }) => {
  const email = uniqueEmail("zh-reader");
  await signUpVerified(page, email);
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  await sql`insert into reader_role (user_id, granted_by) values (${u!.id}, ${u!.id})`;
  await sql`insert into guideline_acceptance (user_id, version) select ${u!.id}, coalesce(max(id), 0) from text_version where kind = 'guidelines'`;
  await sql`insert into reader_profile (user_id, display_name, bio, focus, approved_at, taking_requests) values (${u!.id}, 'Mei', '', '{}', now(), false)`;
  const saved = await page.request.post("/api/reader/log", {
    headers: { origin: baseURL ?? "" },
    // What the reader typed: the position labels are their own words.
    data: { readOn: "2026-11-20", place: "online", name: "Hannah", question: "", notes: "", consent: true, spread: "three_pairs", cards: { positions: [["过去", "the-fool", "two-of-cups"], ["现在", "the-hermit", "page-of-swords"], ["未来", "the-star", "ten-of-cups"]].map(([label, card, clar]) => ({ label, card: { id: card, reversed: false }, clarifier: { id: clar, reversed: true } })), extras: [] } }
  });
  expect(saved.ok()).toBe(true);
  const { id } = (await saved.json()) as { id: string };
  const res = await page.request.put("/api/locale", { headers: { origin: baseURL ?? "" }, data: { locale: "zh" } });
  expect(res.ok()).toBe(true);
  const found = await crawl(["/desk", "/desk/profile", "/desk/earnings", "/desk/log", "/desk/log/new", `/desk/log/${id}`].map((p) => [page, p] as [Page, string]), email);
  expect(found).toEqual([]);
  // The card itself is named in Chinese.
  await page.goto(`/desk/log/${id}`);
  await expect(page.getByText("星星").first()).toBeVisible();
});
