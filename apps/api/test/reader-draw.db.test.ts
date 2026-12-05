import { majors, minors } from "@astro/cards";
import { claim, release } from "@astro/app-core/paid/reader/desk";
import { drawnCards } from "@astro/app-core/paid/cards";
import { readerPickSealed, readerRecordOwnDeck } from "@astro/app-core/paid/reader/draw";
import { resetAndMigrate } from "@astro/db/testing";
import { verifyCommitment } from "@astro/draw";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, http, person } from "./helpers";
import { readerWithProfile, seedReaderSetup } from "./paid-fixtures";

const H = 3_600_000;
const NOW = new Date("2026-11-30T02:00:00Z");

async function reader(name = "Luna") {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  return r;
}
/** A reader-picks request held by `readerId`, waiting for its cards. */
async function held(readerId: string, spread: "one" | "three" = "three") {
  const p = await person();
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, reader_id, deadline_at, hold_until)
    values (${p.uid}, 'reader', ${spread}, 'What now?', 'sgd', 3500, 'reader_picking', 'live', 'Asia/Singapore', '2026-11-30', 'reader', ${readerId}, ${new Date(NOW.getTime() + 48 * H)}, ${new Date(NOW.getTime() + 24 * H)}) returning id`;
  return r!.id;
}
const row = async (id: string) => (await admin<{ status: string; draw_session_id: string | null }[]>`select status, draw_session_id from paid_reading where id = ${id}`)[0]!;
const session = async (sid: string) => (await admin<{ status: string; source: string; kind: string; user_id: string }[]>`select status, source, kind, user_id from draw_session where id = ${sid}`)[0]!;
const decks = async (sid: string) => admin<{ stage: string; order: string[]; orientations: string[]; picks: number[]; salt: string; fingerprint: string }[]>`select stage, "order", orientations, picks, salt, fingerprint from draw_deck where session_id = ${sid} order by stage`;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string; message?: string }) => `${e.status ?? ""} ${e.code ?? e.message}`.trim());
const M = majors.map((c) => c.id);
const m = minors.map((c) => c.id);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  await seedReaderSetup();
});
afterAll(closeAll);

describe("the reader's draw", () => {
  it("lets the holding reader pick from the sealed deck, and nobody else", async () => {
    const luna = await reader();
    const other = await reader("Nova");
    const id = await held(luna.uid);
    expect(await code(readerPickSealed(http, other.uid, id, "majors", [0, 1, 2], NOW))).toBe("404 not_found");
    const first = await readerPickSealed(http, luna.uid, id, "majors", [0, 1, 2], NOW);
    expect(first.status).toBe("picking");
    expect(first.cards).toHaveLength(3);
    expect((await row(id)).status).toBe("reader_picking");
    const done = await readerPickSealed(http, luna.uid, id, "minors", [5, 6, 7], NOW);
    expect(done.status).toBe("complete");
    const r = await row(id);
    expect(r.status).toBe("claimed");
    const s = await session(r.draw_session_id!);
    expect(s).toMatchObject({ status: "complete", source: "sealed", kind: "paid" });
    const [p] = await admin<{ user_id: string }[]>`select user_id from paid_reading where id = ${id}`;
    expect(s.user_id).toBe(p!.user_id);
    for (const d of await decks(r.draw_session_id!)) expect(await verifyCommitment(d.order, d.orientations as ("upright" | "reversed")[], d.salt, d.fingerprint)).toBe(true);
  });

  it("records an own-deck draw and labels the draw session reader_deck", async () => {
    const luna = await reader();
    const id = await held(luna.uid);
    const positions = [
      { card: M[0]!, reversed: false },
      { card: m[0]!, reversed: true },
      { card: M[5]!, reversed: false },
      { card: m[10]!, reversed: false },
      { card: M[21]!, reversed: true },
      { card: m[55]!, reversed: false }
    ];
    await readerRecordOwnDeck(http, luna.uid, id, { positions }, NOW);
    const r = await row(id);
    expect(r.status).toBe("claimed");
    expect(await session(r.draw_session_id!)).toMatchObject({ status: "complete", source: "reader_deck", kind: "paid" });
    const [dm, dn] = await decks(r.draw_session_id!);
    expect(dm).toMatchObject({ stage: "majors", order: [M[0], M[5], M[21]], orientations: ["upright", "upright", "reversed"], picks: [0, 1, 2] });
    expect(dn).toMatchObject({ stage: "minors", order: [m[0], m[10], m[55]], orientations: ["reversed", "upright", "upright"], picks: [0, 1, 2] });

    const one = await held(luna.uid, "one");
    await readerRecordOwnDeck(http, luna.uid, one, { positions: [{ card: m[3]!, reversed: false }] }, NOW);
    expect((await row(one)).status).toBe("claimed");
  });

  it("records a draw from the reader's Medieval Feathers deck with its deck titles for the AI, and refuses extras from Astro's deck", async () => {
    const luna = await reader();
    const id = await held(luna.uid);
    const positions = [M[0], m[0], "le-consultant", m[1], M[11], m[2]].map((card) => ({ card: card!, reversed: false }));
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions }, NOW))).toBe("422 bad_cards");
    await readerRecordOwnDeck(http, luna.uid, id, { positions }, NOW, "medieval_feathers");
    const sid = (await row(id)).draw_session_id!;
    expect((await admin<{ deck: string }[]>`select deck from draw_session where id = ${sid}`)[0]!.deck).toBe("medieval_feathers");
    expect((await admin<{ log_deck: string }[]>`select log_deck from "user" where id = ${luna.uid}`)[0]!.log_deck).toBe("medieval_feathers");
    const cards = await drawnCards(http, sid, "three");
    expect(cards.map((c) => [c.name, c.alias ?? null])).toEqual([["The Fool", "Le Mat"], ["Ace of Wands", "As de Bâtons"], ["Le Consultant", null], ["Two of Wands", "Deux de Bâtons"], ["Justice", "La Justice"], ["Three of Wands", "Trois de Bâtons"]]);
    expect(cards.every((c) => c.fromDeck === "medieval_feathers")).toBe(true);
    expect((await drawnCards(http, sid, "three", "zh"))[4]!.alias).toBe("Justice · La Justice");
  });

  it("refuses an own-deck draw with a repeated card, a Minor card in a Three pairs position, or the wrong count", async () => {
    const luna = await reader();
    const id = await held(luna.uid);
    const six = (over: Partial<Record<number, string>> = {}) => [M[0], m[0], M[1], m[1], M[2], m[2]].map((c, i) => ({ card: over[i] ?? c!, reversed: false }));
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: six({ 2: M[0] }) }, NOW))).toBe("422 bad_cards");
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: six({ 0: m[9] }) }, NOW))).toBe("422 bad_cards");
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: six({ 1: M[9] }) }, NOW))).toBe("422 bad_cards");
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: six().slice(0, 5) }, NOW))).toBe("422 bad_cards");
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: six({ 3: "not-a-card" }) }, NOW))).toBe("422 bad_cards");
    expect((await row(id))).toMatchObject({ status: "reader_picking", draw_session_id: null });
  });

  it("keeps the picked cards when the reader releases the request", async () => {
    const luna = await reader();
    const nova = await reader("Nova");
    const id = await held(luna.uid);
    await readerPickSealed(http, luna.uid, id, "majors", [3, 4, 5], NOW);
    const sid = (await row(id)).draw_session_id!;
    await release(http, luna.uid, id, NOW);
    expect(await row(id)).toMatchObject({ status: "queued", draw_session_id: sid });
    await claim(http, nova.uid, id, NOW);
    expect((await row(id)).status).toBe("reader_picking");
    expect((await decks(sid))[0]!.picks).toEqual([3, 4, 5]);
    expect((await readerPickSealed(http, nova.uid, id, "minors", [1, 2, 3], NOW)).status).toBe("complete");
    expect((await row(id)).status).toBe("claimed");
  });

  it("refuses a second draw once the cards are set", async () => {
    const luna = await reader();
    const id = await held(luna.uid, "one");
    await readerPickSealed(http, luna.uid, id, "single", [7], NOW);
    expect(await code(readerRecordOwnDeck(http, luna.uid, id, { positions: [{ card: M[1]!, reversed: false }] }, NOW))).toBe("409 cards_set");
    expect(await code(readerPickSealed(http, luna.uid, id, "single", [8], NOW))).toBe("409 cards_set");
    const half = await held(luna.uid);
    await readerPickSealed(http, luna.uid, half, "majors", [0, 1, 2], NOW);
    expect(await code(readerRecordOwnDeck(http, luna.uid, half, { positions: [M[0], m[0], M[1], m[1], M[2], m[2]].map((c) => ({ card: c!, reversed: false })) }, NOW))).toBe("409 cards_set");
  });
});
