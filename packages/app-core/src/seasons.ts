import { and, eq, runBatch, schema, sql, type AnyDb } from "@astro/db";
import { localDay, openSeasons, type SeasonKind } from "@astro/draw";
import { getSettings, parseSetting } from "@astro/server";
import { getReadingQuery, getReadingShape, type Reading } from "./draw/service";
import { noteQuery } from "./journal";

/** A seasonal spread open today, for the Today card (Plan 5 Part 4b). */
export interface SeasonCard {
  kind: SeasonKind;
  key: string;
  /** The last local day it's open (YYYY-MM-DD). */
  closes: string;
  /** The person's draw for this season, once started. */
  sessionId: string | null;
  status: "open" | "picking" | "complete";
}

export interface TodaySeasons {
  seasons: SeasonCard[];
  /** Accounts with no birthday saved, while the Birthday spread is on: Today invites them to add it. */
  addBirthday: boolean;
}

const SWITCH = { lny: "season_lny", mid_autumn: "season_mid_autumn", new_year: "season_new_year", birthday: "season_birthday" } as const;
const SWITCHES = Object.values(SWITCH);
type Switches = Record<SeasonKind, boolean>;
type Draw = { id: string; season: string; status: "picking" | "complete" | "deleted" };

const switchesOf = (raw: Record<string, unknown> | null): Switches =>
  Object.fromEntries(
    Object.entries(SWITCH).map(([kind, key]) => {
      const parsed = parseSetting(key, raw?.[key]);
      return [kind, parsed.success ? parsed.data : true];
    })
  ) as Switches;

/** The season keys that could be open this year, whatever the birthday (its key depends only on the year). */
const candidateKeys = (day: string) => {
  const y = Number(day.slice(0, 4));
  return [...openSeasons(day, null).map((s) => s.key), `birthday-${y}`, `birthday-${y - 1}`];
};

/**
 * The query behind `seasonsFor` (the person's birthday, the switches and their seasonal draws that could matter today),
 * one round trip, for batching with Today's other queries.
 */
export function seasonsQuery(db: AnyDb, userId: string, tz: string, now: Date) {
  const keys = candidateKeys(localDay(now, tz));
  return db
    .select({
      birthday: schema.user.birthday,
      switches: sql<Record<string, unknown> | null>`(select json_object_agg(key, value) from app_setting where key in (${sql.join(SWITCHES.map((k) => sql`${k}`), sql`, `)}))`,
      draws: sql<Draw[] | null>`(select json_agg(json_build_object('id', d.id, 'season', d.season, 'status', d.status)) from draw_session d
        where d.user_id = ${userId} and d.kind = 'season' and d.season in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)}))`
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
}

/** Today's seasonal cards from `seasonsQuery`'s rows. A deleted draw shows no card: that season is used. */
export function seasonsShape(rows: { birthday: string | null; switches: Record<string, unknown> | null; draws: Draw[] | null }[], tz: string, now: Date): TodaySeasons {
  const r = rows[0];
  if (!r) return { seasons: [], addBirthday: false };
  const on = switchesOf(r.switches);
  const seasons = openSeasons(localDay(now, tz), r.birthday)
    .filter((s) => on[s.kind])
    .flatMap((s): SeasonCard[] => {
      const d = r.draws?.find((x) => x.season === s.key);
      if (d?.status === "deleted") return [];
      return [{ kind: s.kind, key: s.key, closes: s.closes, sessionId: d?.id ?? null, status: d ? d.status : "open" }];
    });
  return { seasons, addBirthday: on.birthday && !r.birthday };
}

/** The seasonal spreads open today for this person, with their draws. One query. */
export async function seasonsFor(db: AnyDb, userId: string, tz: string, now: Date = new Date()): Promise<TodaySeasons> {
  return seasonsShape(await seasonsQuery(db, userId, tz, now), tz, now);
}

/** What a guest sees: the seasons open in their time zone (no birthday), each with "Sign up free to draw it". */
export async function guestSeasons(db: AnyDb, tz: string, now: Date = new Date()): Promise<SeasonCard[]> {
  const raw = await getSettings(db, SWITCHES);
  const on = switchesOf(raw);
  return openSeasons(localDay(now, tz), null)
    .filter((s) => on[s.kind])
    .map((s) => ({ kind: s.kind, key: s.key, closes: s.closes, sessionId: null, status: "open" as const }));
}

/** True when this season key is open for this person today and switched on (checked again before every start). */
export async function canStartSeason(db: AnyDb, userId: string, tz: string, key: string, now: Date = new Date()): Promise<boolean> {
  return (await seasonsFor(db, userId, tz, now)).seasons.some((s) => s.key === key);
}

export interface SeasonDrawView {
  reading: Reading;
  note: string | null;
  /** Paid AI readings of this spread past payment, newest first. */
  aiReadings: { id: string; status: string; question: string; createdAt: string }[];
}

/** One of the person's seasonal spreads with its note and AI readings; null if it isn't theirs or isn't one. */
export async function seasonDraw(db: AnyDb, userId: string, id: string): Promise<SeasonDrawView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const pr = schema.paidReading;
  const [rows, note, ai] = await runBatch(db, [
    getReadingQuery(db, { kind: "user", userId, timeZone: "UTC" }, id),
    noteQuery(db, userId, id),
    db
      .select({ id: pr.id, status: pr.status, question: pr.question, createdAt: pr.createdAt })
      .from(pr)
      .where(and(eq(pr.drawSessionId, id), eq(pr.userId, userId), sql`${pr.status} not in ('awaiting_payment', 'expired')`))
      .orderBy(sql`${pr.createdAt} desc`)
  ] as const);
  const s = rows[0];
  if (!s || s.kind !== "season" || s.status === "deleted") return null;
  return {
    reading: getReadingShape(rows),
    note: note[0]?.body ?? null,
    aiReadings: ai.map((r) => ({ id: r.id, status: r.status, question: r.question, createdAt: new Date(r.createdAt).toISOString() }))
  };
}
