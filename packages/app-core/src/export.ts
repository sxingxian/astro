import { getCard, isOracleCard, oracleName } from "@astro/cards";
import { and, asc, eq, inArray, schema, sql, type AnyDb } from "@astro/db";
import { SEASON_POSITIONS, seasonOf } from "@astro/draw";
import { HttpError } from "@astro/server";
import { getReadingShape, ORACLE_POSITIONS, withDecks, type DrawnCard } from "./draw/service";
import type { Draft } from "./paid/replies";

/**
 * "Download my data" (Plan 5 Part 2): the browser asks for one part at a time, 50 rows a page, oldest first, and
 * joins the pages into one file. Only what the person can already see in the app, with no internal ids or secrets.
 */
export type ExportPart = "account" | "readings" | "paid";
export const EXPORT_PAGE = 50;

const PLACES = ["past", "present", "future"] as const;

/** A page cursor: the last row's time and id, so rows that share a time are never skipped or repeated. */
function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString("base64url");
}

function decodeCursor(cursor: string): [string, string] {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && !Number.isNaN(Date.parse(v[0])) && typeof v[1] === "string" && /^[0-9a-f-]{36}$/i.test(v[1])) return [v[0], v[1]];
  } catch {
    // fall through
  }
  throw new HttpError(400, "bad_cursor");
}

const card = (place: string, c: DrawnCard) => ({ place, name: isOracleCard(c.cardId) ? oracleName(c.cardId) : getCard(c.cardId).name, orientation: c.orientation });

export async function exportPage(db: AnyDb, userId: string, part: ExportPart, cursor: string | null, includePrivate: boolean): Promise<{ rows: unknown[]; next: string | null }> {
  if (part === "account") {
    const u = schema.user;
    const [row] = await db.select({ email: u.email, name: u.name, timeZone: u.timeZone, joined: u.createdAt }).from(u).where(eq(u.id, userId));
    return { rows: row ? [{ email: row.email, name: row.name, timeZone: row.timeZone, joined: row.joined.toISOString().slice(0, 10) }] : [], next: null };
  }
  const after = cursor ? decodeCursor(cursor) : null;

  if (part === "readings") {
    const s = schema.drawSession;
    const rows = await db
      .select({
        ...withDecks,
        note: sql<string | null>`(select body from reading_note where session_id = ${s.id})`,
        checkIn: sql<{ outcome: string; note: string | null } | null>`(select json_build_object('outcome', outcome, 'note', note) from check_in where session_id = ${s.id})`,
        // A log of the person's own oracle deck: their typed cards and words (three ways, 20 Dec).
        ownOracle: sql<{ card: string; words: string | null }[] | null>`(select json_agg(json_build_object('card', o.card_name, 'words', o.message) order by o.position) from own_oracle_card o where o.session_id = ${s.id})`
      })
      .from(s)
      .where(
        and(
          eq(s.userId, userId),
          eq(s.status, "complete"),
          inArray(s.kind, ["daily", "own"]),
          includePrivate ? undefined : eq(s.private, false),
          after ? sql`(${s.completedAt}, ${s.id}) > (${after[0]}::timestamptz, ${after[1]}::uuid)` : undefined
        )
      )
      .orderBy(asc(s.completedAt), asc(s.id))
      .limit(EXPORT_PAGE + 1);
    const page = rows.slice(0, EXPORT_PAGE);
    const last = page.at(-1);
    return { rows: page.map(readingRow), next: rows.length > EXPORT_PAGE && last?.completedAt ? encodeCursor(last.completedAt, last.id) : null };
  }

  const p = schema.paidReading;
  const rows = await db
    .select()
    .from(p)
    .where(
      and(
        eq(p.userId, userId),
        sql`${p.status} not in ('awaiting_payment', 'expired')`,
        after ? sql`(${p.createdAt}, ${p.id}) > (${after[0]}::timestamptz, ${after[1]}::uuid)` : undefined
      )
    )
    .orderBy(asc(p.createdAt), asc(p.id))
    .limit(EXPORT_PAGE + 1);
  const page = rows.slice(0, EXPORT_PAGE);
  const names = await readerNames(db, page.map((r) => r.readerId).filter((x): x is string => x !== null));
  const rr = schema.readerReview;
  const reviews = page.length
    ? new Map(
        (await db.select({ id: rr.paidReadingId, stars: rr.stars, comment: rr.comment, createdAt: rr.createdAt }).from(rr).where(and(eq(rr.userId, userId), inArray(rr.paidReadingId, page.map((r) => r.id))))).map((v) => [v.id, { stars: v.stars, comment: v.comment, date: v.createdAt.toISOString().slice(0, 10) }])
      )
    : new Map();
  const out = page.map((r) => {
    const delivered = r.kind === "reader" ? r.reply !== null && r.status !== "refunding" && r.status !== "refunded" : r.status === "ready";
    const text = (delivered ? ((r.kind === "reader" ? r.reply : r.draft) as Draft | null) : null) ?? null;
    return {
      date: r.localDay,
      kind: r.kind,
      // A Zi Wei reading has no spread: its service and what it read instead (decade, year or a question).
      ...(r.service === "ziwei" ? { service: "ziwei", read: r.ziweiScope } : r.service === "oracle" ? { service: "oracle" } : {}),
      spread: r.spread,
      question: r.question,
      status: r.status,
      price: { amount: (r.amountMinor / 100).toFixed(2), currency: r.currency.toUpperCase() },
      reading: text ? [...text.paragraphs, ...(text.closing ? [text.closing] : [])] : null,
      readerName: r.readerId ? (names.get(r.readerId) ?? null) : null,
      followUp: r.kind === "reader" && delivered && r.followUpQuestion ? { question: r.followUpQuestion, answer: r.status === "answered" ? r.followUpAnswer : null } : null,
      review: reviews.get(r.id) ?? null
    };
  });
  const last = page.at(-1);
  return { rows: out, next: rows.length > EXPORT_PAGE && last ? encodeCursor(last.createdAt, last.id) : null };
}

type ReadingRow = Parameters<typeof getReadingShape>[0][number] & { note: string | null; checkIn: { outcome: string; note: string | null } | null; ownOracle?: { card: string; words: string | null }[] | null };

/** One reading as the person sees it: date, spread, cards with their places, question, notes and check-in. */
function readingRow(row: ReadingRow) {
  const r = getReadingShape([row]);
  const [first, second] = [r.decks.find((d) => d.stage !== "minors"), r.decks.find((d) => d.stage === "minors")];
  const cards =
    r.spread === "oracle_own"
      ? (row.ownOracle ?? []).map((c, i) => ({ place: `card ${i + 1}`, name: c.card, words: c.words }))
      : r.spread === "oracle_one" || r.spread === "oracle_three"
        ? (first?.cards ?? []).map((c, i) => card(r.spread === "oracle_one" ? "card" : (ORACLE_POSITIONS[i] ?? "card"), c))
        : r.spread === "one"
      ? (first?.cards ?? []).slice(0, 1).map((c) => card("card", c))
      : r.spread === "season"
        ? (first?.cards ?? []).map((c, i) => card(SEASON_POSITIONS[seasonOf(r.season ?? "") ?? "lny"][i] ?? "card", c))
        : PLACES.flatMap((place, i) => [first?.cards[i] ? card(`${place} (major)`, first.cards[i]!) : null, second?.cards[i] ? card(`${place} (minor)`, second.cards[i]!) : null].filter((x) => x !== null));
  return {
    date: r.localDay,
    finishedAt: r.completedAt,
    spread: r.spread,
    season: r.season,
    kind: r.kind,
    deck: r.deck,
    question: row.kind === "own" ? row.question : null,
    private: r.private,
    cards,
    // The guidance card (spec 2026-12-09): Astro Oracle's card once drawn, with its seal, or the person's own typed card.
    guidance: r.guidance
      ? r.guidance.source === "own_deck"
        ? { role: r.guidance.role, source: "own_deck", ...r.guidance.typed }
        : r.guidance.then
          ? // Both: the Theme card and the Advice card, from one seal.
            { role: "both", source: "astro_oracle", card: r.guidance.card?.id ?? null, adviceCard: r.guidance.then.card?.id ?? null, fingerprint: r.guidance.fingerprint }
          : { role: r.guidance.role, source: "astro_oracle", card: r.guidance.card?.id ?? null, fingerprint: r.guidance.fingerprint }
      : null,
    notes: row.note,
    checkIn: row.checkIn ? { outcome: row.checkIn.outcome, note: row.checkIn.note } : null
  };
}

async function readerNames(db: AnyDb, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rp = schema.readerProfile;
  const rows = await db.select({ id: rp.userId, name: rp.displayName }).from(rp).where(inArray(rp.userId, [...new Set(ids)]));
  return new Map(rows.flatMap((r) => (r.name ? [[r.id, r.name] as const] : [])));
}
