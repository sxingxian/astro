import { containsContact } from "@astro/app-core/reviews";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, readerWithProfile, seedPaidSetup, seedReaderSetup } from "./paid-fixtures";

// Verified reviews of real readers (Plan 5 Part 3, mockups B3, B4).

const queue = fakeQueue();
const app = () => createApp({ db: () => http, fetch: fakeStripe().fetch });
const REPLY = JSON.stringify({ paragraphs: ["The Star says hope."], closing: "What will you grow?" });
const setComments = (on: boolean) => admin`insert into app_setting (key, value) values ('review_comments_on', ${JSON.stringify(on)}::jsonb) on conflict (key) do update set value = excluded.value`;

/** A reader reading delivered to a person `daysAgo` days ago. */
async function delivered(readerId: string, { daysAgo = 1, status = "ready" } = {}) {
  const p = await person();
  const r = await awaitingReading(p.uid, { kind: "reader", status, chosen: readerId });
  await admin`update paid_reading set reader_id = ${readerId}, reply = ${REPLY}::jsonb, delivered_at = now() - make_interval(days => ${daysAgo}) where id = ${r.id}`;
  return { id: r.id, uid: p.uid, cookie: p.cookie };
}

const post = (id: string, cookie: string, body: unknown, path = "review") =>
  app().request(`/api/ask/${id}/${path}`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, paidEnv(queue));
const get = async <T,>(path: string, cookie: string) => {
  const res = await app().request(path, { headers: { cookie } }, paidEnv(queue));
  return { status: res.status, body: (await res.json()) as T };
};
type Reviews = { average: number | null; count: number; items: { stars: number; comment: string | null; month: string }[] };
type ReviewView = { review: { open: boolean; until: string | null; commentsOn: boolean; mine: { stars: number; comment: string | null } | null } | null };

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  await seedPaidSetup();
  await seedReaderSetup();
  await setComments(true);
});
afterAll(closeAll);

describe("posting a review", () => {
  it("lets the person who received a delivered reading post one review, within 30 days, and shows it to them", async () => {
    const reader = await readerWithProfile(person);
    const r = await delivered(reader.uid);
    expect((await get<ReviewView>(`/api/ask/${r.id}`, r.cookie)).body.review).toMatchObject({ open: true, commentsOn: true, mine: null });
    expect((await post(r.id, r.cookie, { stars: 5, comment: "  Kind and clear.  " })).status).toBe(200);
    expect((await get<ReviewView>(`/api/ask/${r.id}`, r.cookie)).body.review).toMatchObject({ open: false, mine: { stars: 5, comment: "Kind and clear." } });
    expect((await post(r.id, r.cookie, { stars: 4 })).status).toBe(409);
  });

  it("is only for the buyer of a delivered reader reading, within 30 days", async () => {
    const reader = await readerWithProfile(person);
    const r = await delivered(reader.uid);
    const other = await person();
    expect((await post(r.id, other.cookie, { stars: 5 })).status).toBe(404);
    expect((await post(r.id, reader.cookie, { stars: 5 })).status).toBe(404);
    const late = await delivered(reader.uid, { daysAgo: 31 });
    const res = await post(late.id, late.cookie, { stars: 5 });
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([409, "late"]);
    expect((await get<ReviewView>(`/api/ask/${late.id}`, late.cookie)).body.review).toMatchObject({ open: false });
    const waiting = await delivered(reader.uid);
    await admin`update paid_reading set reply = null, delivered_at = null, status = 'claimed' where id = ${waiting.id}`;
    expect((await post(waiting.id, waiting.cookie, { stars: 5 })).status).toBe(404);
    const refunded = await delivered(reader.uid, { status: "refunded" });
    expect((await post(refunded.id, refunded.cookie, { stars: 5 })).status).toBe(404);
    const ai = await person();
    const a = await awaitingReading(ai.uid, { status: "ready" });
    expect((await post(a.id, ai.cookie, { stars: 5 })).status).toBe(404);
  });

  it("refuses stars outside 1 to 5, long comments, contact details and hidden characters", async () => {
    const reader = await readerWithProfile(person);
    const r = await delivered(reader.uid);
    expect((await post(r.id, r.cookie, { stars: 0 })).status).toBe(400);
    expect((await post(r.id, r.cookie, { stars: 6 })).status).toBe(400);
    expect((await post(r.id, r.cookie, { stars: 5, comment: "x".repeat(281) })).status).toBe(400);
    const contact = await post(r.id, r.cookie, { stars: 5, comment: "Lovely, message me at luna [at] mail dot com" });
    expect([contact.status, ((await contact.json()) as { error: string }).error]).toEqual([422, "contact"]);
    expect((await post(r.id, r.cookie, { stars: 5, comment: "Lovely\u200b reading" })).status).toBe(422);
    expect((await post(r.id, r.cookie, { stars: 5, comment: "Lovely reading, 4 out of 5 cards made sense at 3 pm." })).status).toBe(200);
  });

  it("keeps stars only while the portal has comments off", async () => {
    const reader = await readerWithProfile(person);
    await setComments(false);
    const r = await delivered(reader.uid);
    expect((await get<ReviewView>(`/api/ask/${r.id}`, r.cookie)).body.review).toMatchObject({ commentsOn: false });
    expect((await post(r.id, r.cookie, { stars: 4, comment: "Hidden" })).status).toBe(200);
    expect((await admin<{ comment: string | null }[]>`select comment from reader_review where paid_reading_id = ${r.id}`)[0]!.comment).toBeNull();
  });

  it("lets the person delete their own review", async () => {
    const reader = await readerWithProfile(person);
    const r = await delivered(reader.uid);
    await post(r.id, r.cookie, { stars: 2 });
    const other = await person();
    await post(r.id, other.cookie, {}, "review/delete");
    expect((await admin`select 1 from reader_review where paid_reading_id = ${r.id}`).length).toBe(1);
    expect((await post(r.id, r.cookie, {}, "review/delete")).status).toBe(200);
    expect((await admin`select 1 from reader_review where paid_reading_id = ${r.id}`).length).toBe(0);
  });

  it("puts the person's review in Download my data, with its paid reading", async () => {
    const reader = await readerWithProfile(person);
    const r = await delivered(reader.uid);
    await post(r.id, r.cookie, { stars: 5, comment: "Kind." });
    const res = await app().request("/api/export?part=paid", { headers: { cookie: r.cookie } }, paidEnv(queue));
    const page = (await res.json()) as { rows: { review: unknown }[] };
    expect(page.rows[0]!.review).toEqual({ stars: 5, comment: "Kind.", date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });
});

describe("showing reviews", () => {
  it("shows a reader's average from 3 reviews, newest shown comments first, never who wrote them", async () => {
    const reader = await readerWithProfile(person, { name: "Rhea" });
    const viewer = await person();
    const rows = [await delivered(reader.uid), await delivered(reader.uid)];
    await post(rows[0]!.id, rows[0]!.cookie, { stars: 5, comment: "First" });
    await post(rows[1]!.id, rows[1]!.cookie, { stars: 4 });
    expect((await get<Reviews>(`/api/readers/${reader.uid}/reviews`, viewer.cookie)).body).toEqual({ average: null, count: 2, items: [] });
    const options = async () => (await get<{ readers: { id: string; rating: { average: number; count: number } | null }[] }>("/api/ask/options?kind=reader", viewer.cookie)).body.readers.find((x) => x.id === reader.uid)!;
    expect((await options()).rating).toBeNull();

    const third = await delivered(reader.uid);
    await post(third.id, third.cookie, { stars: 4, comment: "Third" });
    await admin`update reader_review set created_at = now() + interval '1 minute' where paid_reading_id = ${third.id}`;
    const got = await get<Reviews>(`/api/readers/${reader.uid}/reviews`, viewer.cookie);
    expect(got.body).toMatchObject({ average: 4.3, count: 3 });
    expect(got.body.items.map((i) => i.comment)).toEqual(["Third", "First"]);
    expect(got.body.items[0]!.month).toMatch(/^\d{4}-\d{2}$/);
    const text = JSON.stringify(got.body);
    for (const r of [...rows, third]) expect(text).not.toContain(r.uid);
    expect((await options()).rating).toEqual({ average: 4.3, count: 3 });

    await admin`update reader_review set comment_status = 'removed' where paid_reading_id = ${third.id}`;
    expect((await get<Reviews>(`/api/readers/${reader.uid}/reviews`, viewer.cookie)).body.items.map((i) => i.comment)).toEqual(["First"]);
    await setComments(false);
    const off = await get<Reviews>(`/api/readers/${reader.uid}/reviews`, viewer.cookie);
    expect(off.body).toMatchObject({ average: 4.3, count: 3, items: [] });
  });

  it("answers 404 for someone who isn't an approved reader", async () => {
    const viewer = await person();
    expect((await get(`/api/readers/${viewer.uid}/reviews`, viewer.cookie)).status).toBe(404);
  });
});

describe("the reader's Desk", () => {
  type Desk = { items: { ref: string; stars: number; comment: string | null; month: string; reported: boolean }[]; count: number; average: number | null };
  const report = (ref: string, cookie: string, note: string) =>
    app().request(`/api/desk/reviews/${ref}/report`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify({ note }) }, paidEnv(queue));

  it("shows readers their own reviews from 3, by month and without the reading or who wrote it, and lets them report one once", async () => {
    const reader = await readerWithProfile(person, { name: "Ivy" });
    const rows = [await delivered(reader.uid), await delivered(reader.uid)];
    await post(rows[0]!.id, rows[0]!.cookie, { stars: 1, comment: "Awful and rude." });
    await post(rows[1]!.id, rows[1]!.cookie, { stars: 5 });
    expect((await get<Desk>("/api/desk/reviews", reader.cookie)).body).toEqual({ items: [], count: 2, average: null });
    const third = await delivered(reader.uid);
    await post(third.id, third.cookie, { stars: 4, comment: "Helpful." });

    const desk = await get<Desk>("/api/desk/reviews", reader.cookie);
    expect(desk.body).toMatchObject({ count: 3, average: 3.3 });
    expect(desk.body.items.map((i) => i.stars).sort()).toEqual([1, 4, 5]);
    const text = JSON.stringify(desk.body);
    for (const r of [...rows, third]) {
      expect(text).not.toContain(r.id);
      expect(text).not.toContain(r.uid);
    }
    const rude = desk.body.items.find((i) => i.stars === 1)!;
    expect((await report(rude.ref, reader.cookie, "x".repeat(181))).status).toBe(400);
    expect((await report(rude.ref, reader.cookie, "Never said this; not my client's words.")).status).toBe(200);
    expect((await report(rude.ref, reader.cookie, "Again")).status).toBe(409);
    const [row] = await admin<{ report_note: string; comment_status: string }[]>`select report_note, comment_status from reader_review where ref = ${rude.ref}`;
    expect(row).toEqual({ report_note: "Never said this; not my client's words.", comment_status: "shown" });
    expect((await get<Desk>("/api/desk/reviews", reader.cookie)).body.items.find((i) => i.ref === rude.ref)!.reported).toBe(true);

    const other = await readerWithProfile(person, { name: "Zed" });
    expect((await report(rude.ref, other.cookie, "Not mine")).status).toBe(404);
    expect((await get("/api/desk/reviews", rows[0]!.cookie)).status).toBe(404);
  });

  it("hides comments on the Desk too while the portal has comments off", async () => {
    const reader = await readerWithProfile(person, { name: "Kai" });
    for (let i = 0; i < 3; i++) {
      const r = await delivered(reader.uid);
      await post(r.id, r.cookie, { stars: 4, comment: `Comment ${i}` });
    }
    await setComments(false);
    const desk = await get<Desk>("/api/desk/reviews", reader.cookie);
    expect(desk.body.items.map((i) => i.comment)).toEqual([null, null, null]);
  });
});

describe("the contact filter", () => {
  it.each([
    "a@b.co",
    "write to luna.reader@gmail.com",
    "a [at] b dot com",
    "name at gmail dot com",
    "see www.x.sg",
    "find me at x.com/me",
    "t.me/luna",
    "https://luna.example",
    "call +65 9123 4567",
    "9123-4567",
    "dm @luna_reads",
    "加我微信 luna88",
    "QQ：１２３４５６７８",
    "ｌｕｎａ＠ｇｍａｉｌ．ｃｏｍ",
    "扣扣找我"
  ])("catches %s", (text) => expect(containsContact(text)).toBe(true));
  it.each(["解读很温柔，也很准确。谢谢！", "欢迎参加我们的活动，收获很多。", "五颗星，推荐给朋友。"])("passes Chinese: %s", (text) => expect(containsContact(text)).toBe(false));
  it.each(["4 out of 5", "at 3 pm she said so", "Spot on. Thank you!", "Read on 12 Nov 2026", "e.g. the Star"])("passes %s", (text) => expect(containsContact(text)).toBe(false));
});
