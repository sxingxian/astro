import { DECKS, deckCards, getCard, GUIDANCE_ROLES, inDeck } from "@astro/cards";
import { formatDate } from "@astro/copy/dates";
import { rowsOf, sql, type AnyDb } from "@astro/db";
import { HttpError, noContact } from "@astro/server";
import { z } from "zod";
import { typedGuidance, type TypedGuidance } from "./guidance-input";
import { readerStatus } from "./readers";

// Any card some deck has; which deck is checked against the entry's own deck below.
const CARD_IDS = new Set(deckCards("medieval_feathers").map((c) => c.id));
const PageSize = 30;

const CardPick = z.object({ id: z.string().refine((id) => CARD_IDS.has(id)), reversed: z.boolean() });
const Position = z.object({ label: z.string().trim().min(1).max(30), card: CardPick, clarifier: CardPick.optional() });

/** The cards of one entry: 1 or 3 positions (three pairs: a Major and a Minor clarifier each), up to 6 accompanying cards. */
export const LogCards = z.object({
  positions: z.array(Position).min(1).max(3),
  extras: z.array(z.object({ card: CardPick, attachedTo: z.number().int().min(0).max(2).nullable() })).max(6)
});
export type LogCards = z.infer<typeof LogCards>;

// "First name or nickname only": refuse anything that looks like an email address or a phone number.

export const LogInput = z
  .object({
    readOn: z.iso.date(),
    place: z.enum(["in_person", "online", "event"]),
    name: z.string().trim().min(1).max(60).refine(noContact),
    question: z.string().trim().max(280).optional().transform((v) => v || null),
    notes: z.string().trim().max(4000).optional().transform((v) => v || null),
    consent: z.literal(true),
    spread: z.enum(["one", "three_any", "three_pairs"]),
    deck: z.enum(DECKS).default("astro"),
    cards: LogCards,
    // An oracle card from the reader's own deck, in their words (guidance card, spec 2026-12-09 §6.7).
    guidance: z
      .object({ role: z.enum(GUIDANCE_ROLES), deckName: z.string().max(200).optional(), cardName: z.string().max(200), message: z.string().max(600).optional() })
      .nullable()
      .optional()
      .transform((g) => (g ? typedGuidance(g) : null))
  })
  .superRefine((v, ctx) => {
    const p = v.cards.positions;
    const bad = (message: string) => ctx.addIssue({ code: "custom", message });
    if (p.length !== (v.spread === "one" ? 1 : 3)) bad("positions");
    const pairs = v.spread === "three_pairs";
    for (const pos of p) {
      if (pairs !== Boolean(pos.clarifier)) bad("clarifier");
      if (pairs && pos.clarifier && (getCard(pos.card.id).arcana !== "major" || getCard(pos.clarifier.id).arcana !== "minor")) bad("pairs");
    }
    for (const e of v.cards.extras) if (e.attachedTo !== null && e.attachedTo >= p.length) bad("attachedTo");
    // One physical deck: a card can't come up twice in the same reading.
    const ids = [...p.flatMap((x) => [x.card.id, x.clarifier?.id]), ...v.cards.extras.map((e) => e.card.id)].filter(Boolean);
    if (new Set(ids).size !== ids.length) bad("duplicate");
    if (!ids.every((id) => inDeck(v.deck, id!))) bad("deck");
    if (v.readOn > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) bad("future");
  });
export type LogInput = z.input<typeof LogInput>;

export interface Entry {
  id: string;
  readOn: string;
  place: "in_person" | "online" | "event";
  name: string;
  question: string | null;
  notes: string | null;
  consent: boolean;
  spread: "one" | "three_any" | "three_pairs";
  deck: (typeof DECKS)[number];
  cards: LogCards;
  /** An oracle card from the reader's own deck, in their words. */
  guidance: TypedGuidance | null;
  createdAt: Date;
  updatedAt: Date;
}

type Row = { id: string; read_on: string; place: Entry["place"]; name: string; question: string | null; notes: string | null; consent: boolean; spread: Entry["spread"]; deck: Entry["deck"]; cards: LogCards | string; guidance: TypedGuidance | string | null; created_at: string; updated_at: string };
// Neon's HTTPS client returns a raw query's jsonb as text; postgres.js returns it parsed.
const toEntry = (r: Row): Entry => ({ id: r.id, readOn: String(r.read_on).slice(0, 10), place: r.place, name: r.name, question: r.question, notes: r.notes, consent: r.consent, spread: r.spread, deck: r.deck, cards: typeof r.cards === "string" ? (JSON.parse(r.cards) as LogCards) : r.cards, guidance: typeof r.guidance === "string" ? (JSON.parse(r.guidance) as TypedGuidance) : (r.guidance ?? null), createdAt: new Date(r.created_at), updatedAt: new Date(r.updated_at) });
const COLUMNS = sql`id, to_char(read_on, 'YYYY-MM-DD') as read_on, place, name, question, notes, consent, spread, deck, cards, guidance, created_at, updated_at`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Presets the log forms to the physical deck last logged with: a CTE body run with the save, after CTE "e" saved a row. */
const rememberDeck = (userId: string, deck: string) => sql`update "user" set log_deck = ${deck} where id = ${userId} and log_deck <> ${deck} and exists (select 1 from e)`;

/** Every log function starts here: only someone holding the reader role now may touch their log. */
async function mustBeReader(db: AnyDb, readerId: string): Promise<void> {
  if (!(await readerStatus(db, readerId)).reader) throw new HttpError(403, "not_reader");
}

/** Newest first, 30 at a time. The cursor is opaque to the page: date, time and id of the last entry shown. */
export async function listEntries(db: AnyDb, readerId: string, { cursor }: { cursor?: string | null }): Promise<{ items: Entry[]; nextCursor: string | null }> {
  await mustBeReader(db, readerId);
  let after = sql``;
  if (cursor) {
    const [readOn, createdAt, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
    if (!readOn || !/^\d{4}-\d{2}-\d{2}$/.test(readOn) || !createdAt || Number.isNaN(Date.parse(createdAt)) || !id || !UUID.test(id)) throw new HttpError(400, "invalid_input");
    after = sql`and (read_on, created_at, id) < (${readOn}::date, ${createdAt}::timestamptz, ${id}::uuid)`;
  }
  const rows = rowsOf<Row>(await db.execute(sql`select ${COLUMNS} from reader_log_entry where reader_id = ${readerId} ${after} order by read_on desc, created_at desc, id desc limit ${PageSize + 1}`));
  const items = rows.slice(0, PageSize).map(toEntry);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > PageSize && last ? Buffer.from(`${last.readOn}|${last.createdAt.toISOString()}|${last.id}`).toString("base64url") : null };
}

/** One of the reader's own entries. Someone else's entry is "not found", so ids reveal nothing. */
export async function getEntry(db: AnyDb, readerId: string, id: string): Promise<Entry> {
  await mustBeReader(db, readerId);
  if (!UUID.test(id)) throw new HttpError(404, "not_found");
  const [row] = rowsOf<Row>(await db.execute(sql`select ${COLUMNS} from reader_log_entry where id = ${id}::uuid and reader_id = ${readerId}`));
  if (!row) throw new HttpError(404, "not_found");
  return toEntry(row);
}

/** Creates an entry, or updates one of the reader's own when `id` is given. Returns its id. */
export async function saveEntry(db: AnyDb, readerId: string, input: unknown, id?: string): Promise<string> {
  await mustBeReader(db, readerId);
  const parsed = LogInput.safeParse(input);
  if (!parsed.success) throw new HttpError(400, "invalid_input");
  const v = parsed.data;
  if (id !== undefined) {
    if (!UUID.test(id)) throw new HttpError(404, "not_found");
    const [row] = rowsOf<{ id: string }>(await db.execute(sql`
      with e as (
        update reader_log_entry set read_on = ${v.readOn}, place = ${v.place}, name = ${v.name}, question = ${v.question}, notes = ${v.notes},
          consent = ${v.consent}, spread = ${v.spread}, deck = ${v.deck}, cards = ${JSON.stringify(v.cards)}::jsonb, guidance = ${v.guidance ? JSON.stringify(v.guidance) : null}::jsonb, updated_at = now()
        where id = ${id}::uuid and reader_id = ${readerId} returning id
      ), u as (${rememberDeck(readerId, v.deck)})
      select id from e`));
    if (!row) throw new HttpError(404, "not_found");
    return row.id;
  }
  const [row] = rowsOf<{ id: string }>(await db.execute(sql`
    with e as (
      insert into reader_log_entry (reader_id, read_on, place, name, question, notes, consent, spread, deck, cards, guidance)
      values (${readerId}, ${v.readOn}, ${v.place}, ${v.name}, ${v.question}, ${v.notes}, ${v.consent}, ${v.spread}, ${v.deck}, ${JSON.stringify(v.cards)}::jsonb, ${v.guidance ? JSON.stringify(v.guidance) : null}::jsonb) returning id
    ), u as (${rememberDeck(readerId, v.deck)})
    select id from e`));
  return row!.id;
}

export async function deleteEntry(db: AnyDb, readerId: string, id: string): Promise<void> {
  await mustBeReader(db, readerId);
  if (!UUID.test(id)) throw new HttpError(404, "not_found");
  const rows = rowsOf<{ id: string }>(await db.execute(sql`delete from reader_log_entry where id = ${id}::uuid and reader_id = ${readerId} returning id`));
  if (rows.length === 0) throw new HttpError(404, "not_found");
}

/**
 * One CSV cell: always quoted, quotes doubled, line breaks kept. A value starting with =, +, -, @, tab or carriage
 * return gets a leading apostrophe so spreadsheets show it as text instead of running it as a formula.
 */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

const PLACE = { in_person: "In person", online: "Online", event: "At an event" } as const;
const SPREAD = { one: "One card", three_any: "Three cards", three_pairs: "Major, then Minor" } as const;
const DECK = { astro: "Astro", medieval_feathers: "Medieval Feathers" } as const;
const pick = (c: { id: string; reversed: boolean }) => `${getCard(c.id).name}${c.reversed ? " (reversed)" : ""}`;

/** Every entry of the reader's log as CSV, newest first, dates as "01 Jan 2016" like everywhere else; and how many. */
export async function exportCsv(db: AnyDb, readerId: string): Promise<{ csv: string; rows: number }> {
  await mustBeReader(db, readerId);
  const rows = rowsOf<Row>(await db.execute(sql`select ${COLUMNS} from reader_log_entry where reader_id = ${readerId} order by read_on desc, created_at desc`)).map(toEntry);
  const lines = [["Date", "Where", "Name", "Question", "Spread", "Deck", "Cards", "Accompanying cards", "Oracle card", "Notes", "Consent"]];
  for (const e of rows) {
    const cards = e.cards.positions.map((p) => `${p.label}: ${pick(p.card)}${p.clarifier ? ` + ${pick(p.clarifier)}` : ""}`).join("; ");
    const extras = e.cards.extras.map((x) => `${pick(x.card)}${x.attachedTo === null ? "" : ` (with ${e.cards.positions[x.attachedTo]?.label ?? ""})`}`).join("; ");
    const g = e.guidance;
    const oracle = g ? `${g.role === "theme" ? "Theme" : "Advice"}: ${g.cardName}${g.deckName ? ` (${g.deckName})` : ""}${g.message ? `: ${g.message}` : ""}` : "";
    lines.push([formatDate(e.readOn), PLACE[e.place], e.name, e.question ?? "", SPREAD[e.spread], DECK[e.deck], cards, extras, oracle, e.notes ?? "", e.consent ? "Yes" : "No"]);
  }
  return { csv: lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n", rows: rows.length };
}
