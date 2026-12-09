import { allCards, cardName, deckCards, deckExtras, deckNumeral, isOracleCard, mfHasTitle, mfTitleKey, oracleCards, oracleName } from "@astro/cards";
import { catalogue, defaultFor, entriesFor, fill, isCopyKey, validateOverride, type CopyEntry, type Locale } from "@astro/copy";
import { zh as zhWording } from "@astro/copy/zh";
import { and, desc, eq, schema, sql, type Db } from "@astro/db";
import { fieldText, getMeaning, MEANING_FIELDS, type MeaningField } from "@astro/meanings";
import { marseilleMeaning } from "@astro/meanings/marseille";
import { marseilleMeaningIn } from "@astro/meanings/marseille/zh";
import { meaningIn } from "@astro/meanings/zh";
import { ORACLE_FIELDS, ORACLE_PREFIX, oracleFieldText, oracleMeaning, parseKeywords } from "@astro/meanings/oracle";
import { oracleMeaningIn } from "@astro/meanings/oracle/zh";
import { can, defaultEmailT, HttpError, type AuditEntry, type EmailT, type Role } from "@astro/server";
import { requireLegalDetails } from "./business";

export type TextKind = "landing" | "app" | "meanings" | LegalKind;
/** Each legal page is published on its own. */
export type LegalKind = "terms" | "privacy" | "guidelines";
export const LEGAL_KINDS: readonly LegalKind[] = ["terms", "privacy", "guidelines"];
export type { Locale };

/** Legal pages have no Chinese yet (owner, 1 Dec): they stay English until the lawyer approves a translation. */
function requireLocale(kind: TextKind, locale: Locale): void {
  if (locale !== "en" && (LEGAL_KINDS as readonly string[]).includes(kind)) throw new HttpError(400, "no_translation");
}

interface Actor {
  id: string;
  role: Role;
}

type LogEntry = Omit<AuditEntry, "actorId" | "actorRole" | "ip">;

export interface PublishDeps {
  fetch: typeof fetch;
  /** The landing page's Deploy Hook. Missing in local runs: landing publishes then skip the rebuild. */
  hookUrl: string | undefined;
  now: Date;
  /** Writes an audit entry, in the transaction it's given. */
  log: (entry: LogEntry, db: Db) => Promise<void>;
  /** A fresh authenticator code, when the route needs one: asked for only after the role check passes. */
  verify?: () => Promise<void>;
}

const LANDING_GAP_MS = 2 * 60_000;
const PREVIEW_MS = 30 * 60_000;
const HOOK_TIMEOUT_MS = 10_000;
const MEANING_KEY = /^([a-z0-9-]+)\.(.+)$/;
/** Astro Marseille's meaning overrides are "marseille.<cardId>.<field>", beside Astro's own "<cardId>.<field>". */
const MARSEILLE_PREFIX = "marseille.";

/** A card's meaning key split into its deck, card and field. Not checked against the cards: see entryFor. */
function splitMeaningKey(key: string): { deck: ScreenDeck; cardId: string; field: string } | null {
  // Astro Oracle (guidance card): "oracle.<cardId>.<field>", its own fields.
  if (key.startsWith(ORACLE_PREFIX)) {
    const o = MEANING_KEY.exec(key.slice(ORACLE_PREFIX.length));
    return o ? { deck: "astro_oracle", cardId: o[1]!, field: o[2]! } : null;
  }
  const marseille = key.startsWith(MARSEILLE_PREFIX);
  const m = MEANING_KEY.exec(marseille ? key.slice(MARSEILLE_PREFIX.length) : key);
  return m ? { deck: marseille ? "astro_marseille" : "astro", cardId: m[1]!, field: m[2]! } : null;
}

/** The kind and rules for an editable key: catalogue wording, or a card meaning field "<cardId>.<field>". */
export function entryFor(key: string): { kind: TextKind; entry: CopyEntry } | null {
  if (isCopyKey(key)) {
    const entry = catalogue[key];
    const kind: TextKind = entry.surface === "landing" ? "landing" : entry.surface === "legal" ? (key.slice("legal.".length) as LegalKind) : "app";
    return { kind, entry };
  }
  const m = splitMeaningKey(key);
  if (m?.deck === "astro_oracle") {
    const o = ORACLE_FIELDS.find((f) => f.field === m.field);
    if (!o || !isOracleCard(m.cardId)) return null;
    const current = oracleFieldText(oracleMeaning(m.cardId), o.field);
    return { kind: "meanings", entry: { key, surface: "app", group: `${ORACLE_PREFIX}${m.cardId}`, label: o.label, where: "Card library · Astro Oracle", default: current, max: o.max, placeholders: [] } };
  }
  const spec = m && MEANING_FIELDS.find((f) => f.field === m.field);
  if (!m || !spec) return null;
  let current: string | undefined;
  try {
    // An unknown card id throws: Astro Marseille's 80 cards are the only ones its keys can name.
    current = fieldText(m.deck === "astro_marseille" ? marseilleMeaning(m.cardId) : getMeaning(m.cardId), spec.field);
  } catch {
    return null;
  }
  if (current === undefined) return null; // e.g. "as_clarifier" on a Major
  return { kind: "meanings", entry: { key, surface: "app", group: m.deck === "astro_marseille" ? `${MARSEILLE_PREFIX}${m.cardId}` : m.cardId, label: spec.label, where: "Card library", default: current, max: spec.max, placeholders: [] } };
}

function requireKind(actor: Actor, kind: TextKind, verb: "edit" | "publish"): void {
  const action = kind === "meanings" ? (`meanings.${verb}` as const) : (`text.${verb}` as const);
  if (!can(actor.role, action)) throw new HttpError(403, "forbidden");
}

/**
 * Saves one override as a draft in one language. Nothing changes for visitors until it's published. Each language
 * keeps its own drafts: a key's English and Chinese are separate rows. The rules (limit, placeholders, line breaks)
 * are the English entry's, so both languages fit the same screens.
 */
export async function saveDraft(db: Db, actor: Actor, key: string, value: string, locale: Locale = "en"): Promise<{ kind: TextKind }> {
  const found = entryFor(key);
  if (!found) throw new HttpError(400, "unknown_key");
  requireKind(actor, found.kind, "edit");
  requireLocale(found.kind, locale);
  const check = validateOverride(found.entry, value);
  if (!check.ok) throw new HttpError(422, check.reason);
  // An oracle card's keywords are exactly three, comma separated (or 、 in Chinese).
  if (key.startsWith(ORACLE_PREFIX) && key.endsWith(".keywords") && !parseKeywords(value)) throw new HttpError(422, "three_keywords");
  await db
    .insert(schema.textOverride)
    .values({ key, locale, kind: found.kind, value, updatedBy: actor.id })
    .onConflictDoUpdate({ target: [schema.textOverride.key, schema.textOverride.locale], set: { value, updatedBy: actor.id, updatedAt: sql`now()` } });
  return { kind: found.kind };
}

/** Drops the draft override in one language, so the next publish uses that language's default again. */
export async function useDefault(db: Db, actor: Actor, key: string, locale: Locale = "en"): Promise<{ kind: TextKind }> {
  const found = entryFor(key);
  if (!found) throw new HttpError(400, "unknown_key");
  requireKind(actor, found.kind, "edit");
  await db.delete(schema.textOverride).where(and(eq(schema.textOverride.key, key), eq(schema.textOverride.locale, locale)));
  return { kind: found.kind };
}

/** Checks wording against today's catalogue: keys no longer in it are left out, anything that no longer fits refuses. */
function checkedSnapshot(kind: TextKind, entries: Iterable<[string, string]>): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const [key, value] of entries) {
    const found = entryFor(key);
    if (!found || found.kind !== kind) continue;
    if (!validateOverride(found.entry, value).ok) throw new HttpError(422, "invalid_override");
    snapshot[key] = value;
  }
  return snapshot;
}

/** Every saved override of a kind in one language, checked again. */
async function draftSnapshot(db: Db, kind: TextKind, locale: Locale): Promise<Record<string, string>> {
  return checkedSnapshot(kind, Object.entries(await draftsOf(db, kind, locale)));
}

/** Takes the landing publish slot: at most once every 2 minutes. Inside the publish transaction, so a failed publish frees it. */
async function takeLandingSlot(db: Db, now: Date): Promise<void> {
  const key = "astro-publish-landing";
  const nowMs = now.getTime();
  const rows = await db.execute(sql`
    insert into rate_limit (id, key, count, last_request) values (${key}, ${key}, 1, ${nowMs})
    on conflict (key) do update set count = rate_limit.count + 1, last_request = excluded.last_request
    where rate_limit.last_request <= ${nowMs - LANDING_GAP_MS}
    returning 1`);
  if (rows.length === 0) throw new HttpError(429, "too_soon");
}

/** Calls the Deploy Hook. Only the response status is kept: the URL is the credential and never leaves this function. */
async function rebuildLanding(deps: PublishDeps): Promise<{ status: number }> {
  if (!deps.hookUrl) return { status: 0 };
  try {
    const res = await deps.fetch(deps.hookUrl, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(HOOK_TIMEOUT_MS) });
    return { status: res.status };
  } catch {
    return { status: 0 };
  }
}

async function publishSnapshot(
  db: Db,
  actor: Actor,
  kind: TextKind,
  locale: Locale,
  snapshot: Record<string, string>,
  note: string,
  deps: PublishDeps,
  entry: (version: number) => LogEntry,
  alsoInTx?: (tx: Db) => Promise<void>
) {
  await requireLegalDetails(db, kind, snapshot, deps.now);
  const version = await db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Db;
    if (kind === "landing") await takeLandingSlot(tx, deps.now);
    await alsoInTx?.(tx);
    const [row] = await tx
      .insert(schema.textVersion)
      .values({ kind, locale, snapshot, publishedBy: actor.id, publishedAt: deps.now, note: note.trim() || null })
      .returning({ id: schema.textVersion.id });
    await deps.log(entry(row!.id), tx);
    return row!.id;
  });
  if (kind !== "landing") return { kind, locale, version, rebuild: null };
  // After the commit, so the build reads the new version. The publish stands even if the hook fails.
  return { kind, locale, version, rebuild: await rebuildAndLog(db, version, deps) };
}

async function rebuildAndLog(db: Db, version: number, deps: PublishDeps): Promise<{ status: number }> {
  const rebuild = await rebuildLanding(deps);
  await deps.log({ action: "text.rebuild", entity: "text_version", entityId: String(version), summary: { version, status: rebuild.status } }, db);
  return rebuild;
}

/** Asks Cloudflare to rebuild the landing page again with the live version, when the last request failed or went unanswered. */
export async function rebuildAgain(db: Db, actor: Actor, deps: PublishDeps): Promise<{ version: number; rebuild: { status: number } }> {
  requireKind(actor, "landing", "publish");
  // The build reads both languages, so the newest landing version in either is the one rebuilt.
  const [live] = await db.select({ id: schema.textVersion.id }).from(schema.textVersion).where(eq(schema.textVersion.kind, "landing")).orderBy(desc(schema.textVersion.id)).limit(1);
  if (!live) throw new HttpError(404, "not_found");
  await db.transaction((tx) => takeLandingSlot(tx as unknown as Db, deps.now));
  return { version: live.id, rebuild: await rebuildAndLog(db, live.id, deps) };
}

/** Publishes every draft of a kind in one language as a new version. Landing publishes also rebuild the landing page. */
export async function publish(db: Db, actor: Actor, kind: TextKind, note: string, deps: PublishDeps, locale: Locale = "en") {
  requireKind(actor, kind, "publish");
  requireLocale(kind, locale);
  await deps.verify?.();
  const snapshot = await draftSnapshot(db, kind, locale);
  return publishSnapshot(db, actor, kind, locale, snapshot, note, deps, (version) => ({
    action: "text.publish",
    entity: "text_version",
    entityId: String(version),
    summary: { kind, locale, version, changes: Object.keys(snapshot).length }
  }));
}

/**
 * Publishes an older version's wording again, as a new version, checked against today's catalogue. The drafts of
 * that kind are reset to it too, so the next publish doesn't bring back what the restore undid.
 */
export async function restore(db: Db, actor: Actor, versionId: number, deps: PublishDeps) {
  const [old] = await db.select({ kind: schema.textVersion.kind, locale: schema.textVersion.locale, snapshot: schema.textVersion.snapshot }).from(schema.textVersion).where(eq(schema.textVersion.id, versionId));
  if (!old) throw new HttpError(404, "not_found");
  requireKind(actor, old.kind, "publish");
  await deps.verify?.();
  const locale: Locale = old.locale === "zh" ? "zh" : "en";
  const snapshot = checkedSnapshot(old.kind, Object.entries(old.snapshot));
  // Only that version's language: restoring Chinese leaves the English drafts alone, and the other way round.
  const resetDrafts = async (tx: Db) => {
    await tx.delete(schema.textOverride).where(and(eq(schema.textOverride.kind, old.kind), eq(schema.textOverride.locale, locale)));
    const rows = Object.entries(snapshot).map(([key, value]) => ({ key, locale, kind: old.kind, value, updatedBy: actor.id }));
    if (rows.length) await tx.insert(schema.textOverride).values(rows);
  };
  return publishSnapshot(db, actor, old.kind, locale, snapshot, `Restored version ${versionId}`, deps, (version) => ({
    action: "text.restore",
    entity: "text_version",
    entityId: String(version),
    summary: { kind: old.kind, locale, version, from: versionId }
  }), resetDrafts);
}

/** Saves the current drafts as a preview the app shows for 30 minutes with ?astro-preview=<id>. App wording and meanings only. */
export async function createPreview(db: Db, actor: Actor, kind: TextKind, now: Date, log: (entry: LogEntry) => Promise<void>, locale: Locale = "en"): Promise<{ id: string; expiresAt: Date }> {
  if (kind === "landing") throw new HttpError(400, "no_preview");
  requireKind(actor, kind, "edit");
  requireLocale(kind, locale);
  const snapshot = await draftSnapshot(db, kind, locale);
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const expiresAt = new Date(now.getTime() + PREVIEW_MS);
  await db.delete(schema.textPreview).where(sql`${schema.textPreview.expiresAt} < ${now.toISOString()}`);
  await db.insert(schema.textPreview).values({ id, kind, locale, snapshot, expiresAt });
  // The id is a 30-minute key to unpublished wording, so it stays out of the audit log.
  await log({ action: "text.preview", entity: "text_preview", summary: { kind, locale } });
  return { id, expiresAt };
}

/** Published versions of a kind in one language, newest first, for the history panel. */
export async function history(db: Db, kind: TextKind, limit = 20, locale: Locale = "en") {
  return db
    .select({ id: schema.textVersion.id, publishedAt: schema.textVersion.publishedAt, note: schema.textVersion.note, by: schema.user.email })
    .from(schema.textVersion)
    .leftJoin(schema.user, eq(schema.user.id, schema.textVersion.publishedBy))
    .where(and(eq(schema.textVersion.kind, kind), eq(schema.textVersion.locale, locale)))
    .orderBy(desc(schema.textVersion.id))
    .limit(limit);
}

/** The published email wording, for the portal's own emails (team invites, AI key alerts). Defaults if unreadable. */
export async function emailT(db: Db): Promise<EmailT> {
  try {
    // The portal's own emails go to staff in English.
    const [row] = await db.select({ snapshot: schema.textVersion.snapshot }).from(schema.textVersion).where(and(eq(schema.textVersion.kind, "app"), eq(schema.textVersion.locale, "en"))).orderBy(desc(schema.textVersion.id)).limit(1);
    const o = row?.snapshot ?? {};
    return (key, values) => fill(o[key] ?? catalogue[key].default, values ?? {});
  } catch (e) {
    console.error("email wording unavailable, using defaults", e);
    return defaultEmailT;
  }
}

// ---- Screens -------------------------------------------------------------------------------------------------

export type TextTab = "landing" | "app" | "email" | "legal";

export interface TextItem {
  key: string;
  group: string;
  label: string;
  where: string;
  default: string;
  max: number;
  placeholders: readonly string[];
  /** The saved draft override, if any. */
  draft: string | null;
  /** The published override, if any. */
  live: string | null;
  /** In Chinese: the English wording beside it (published, else the default), for comparing and for finding a line. */
  english?: string;
}

export interface Pending {
  key: string;
  title: string;
}

export interface LiveVersion {
  id: number;
  publishedAt: string;
  /** Landing only: the Deploy Hook's answer to the last rebuild request (0 = no answer). */
  rebuildStatus: number | null;
}

export interface HistoryRow {
  id: number;
  publishedAt: string;
  by: string | null;
  note: string | null;
}

const kindOf = (tab: Exclude<TextTab, "legal">): TextKind => (tab === "landing" ? "landing" : "app");

async function liveOf(db: Db, kind: TextKind, locale: Locale = "en"): Promise<{ id: number; publishedAt: Date; snapshot: Record<string, string> } | null> {
  const [row] = await db
    .select({ id: schema.textVersion.id, publishedAt: schema.textVersion.publishedAt, snapshot: schema.textVersion.snapshot })
    .from(schema.textVersion)
    .where(and(eq(schema.textVersion.kind, kind), eq(schema.textVersion.locale, locale)))
    .orderBy(desc(schema.textVersion.id))
    .limit(1);
  return row ?? null;
}

async function draftsOf(db: Db, kind: TextKind, locale: Locale = "en"): Promise<Record<string, string>> {
  const rows = await db
    .select({ key: schema.textOverride.key, value: schema.textOverride.value })
    .from(schema.textOverride)
    .where(and(eq(schema.textOverride.kind, kind), eq(schema.textOverride.locale, locale)));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Keys whose draft differs from what's published (a new override, a changed one, or one going back to default). */
function pendingKeys(drafts: Record<string, string>, live: Record<string, string>): string[] {
  return [...new Set([...Object.keys(drafts), ...Object.keys(live)])].filter((k) => drafts[k] !== live[k] && entryFor(k) !== null).sort();
}

async function lastRebuild(db: Db, version: number): Promise<number | null> {
  const [row] = await db
    .select({ summary: schema.auditLog.summary })
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "text.rebuild"), eq(schema.auditLog.entityId, String(version))))
    .orderBy(desc(schema.auditLog.id))
    .limit(1);
  const status = (row?.summary as { status?: unknown } | undefined)?.status;
  return typeof status === "number" ? status : null;
}

const historyRows = async (db: Db, kind: TextKind, locale: Locale = "en"): Promise<HistoryRow[]> =>
  (await history(db, kind, 10, locale)).map((h) => ({ id: h.id, publishedAt: h.publishedAt.toISOString(), by: h.by, note: h.note }));

/**
 * Everything the Text screen shows for one tab in one language. App and Emails share one published set ("app").
 * In Chinese each line also carries its English, so the owner can compare them and find a line by either.
 */
export async function textScreen(db: Db, tab: Exclude<TextTab, "legal">, locale: Locale = "en") {
  const kind = kindOf(tab);
  const [drafts, live, english] = await Promise.all([draftsOf(db, kind, locale), liveOf(db, kind, locale), locale === "en" ? null : liveOf(db, kind, "en")]);
  const published = live?.snapshot ?? {};
  const items: TextItem[] = entriesFor(tab).map((e) => ({
    key: e.key,
    group: e.group,
    label: e.label,
    where: e.where,
    default: defaultFor(e, locale, zhWording),
    max: e.max,
    placeholders: e.placeholders,
    draft: drafts[e.key] ?? null,
    live: published[e.key] ?? null,
    ...(locale === "en" ? {} : { english: english?.snapshot[e.key] ?? e.default })
  }));
  const pending: Pending[] = pendingKeys(drafts, published).map((key) => {
    const e = entryFor(key)!.entry;
    return { key, title: `${e.group} · ${e.label}` };
  });
  return {
    kind,
    items,
    pending,
    live: live ? { id: live.id, publishedAt: live.publishedAt.toISOString(), rebuildStatus: kind === "landing" ? await lastRebuild(db, live.id) : null } : null,
    history: await historyRows(db, kind, locale)
  };
}

export interface CardField {
  key: string;
  field: MeaningField;
  label: string;
  max: number;
  default: string;
  draft: string | null;
  live: string | null;
  /** In Chinese: the English meaning beside it. */
  english?: string;
}

/** The deck the Card library shows: Astro's own 78, Astro Marseille's 80, or Astro Oracle's 52 (guidance cards). */
export type ScreenDeck = "astro" | "astro_marseille" | "astro_oracle";

/** Each Marseille card's printed title in one language: published app wording, else the default. XIII has none. */
export async function marseilleTitles(db: Db, locale: Locale): Promise<Map<string, string>> {
  const published = (await liveOf(db, "app", locale))?.snapshot ?? {};
  const titles = new Map<string, string>();
  for (const c of deckCards("astro_marseille")) {
    if (!mfHasTitle(c.id)) continue;
    const key = mfTitleKey(c.id);
    if (isCopyKey(key)) titles.set(c.id, published[key] ?? defaultFor(catalogue[key], locale, zhWording));
  }
  return titles;
}

/**
 * Everything the Card library shows: the list of cards, one card's fields, what's waiting to publish, and history.
 * Astro Marseille lists its 80 cards (the two extras with the Majors) with their numerals and titles, and keeps its
 * meanings under "marseille." keys. Drafts of both decks publish together as one "meanings" version.
 */
export async function cardScreen(db: Db, cardId: string, locale: Locale = "en", deck: ScreenDeck = "astro") {
  const marseille = deck === "astro_marseille";
  const [drafts, live] = await Promise.all([draftsOf(db, "meanings", locale), liveOf(db, "meanings", locale)]);
  const published = live?.snapshot ?? {};
  const pending = pendingKeys(drafts, published);
  if (deck === "astro_oracle") return { ...(await oracleScreen(db, cardId, locale, drafts, published, pending)), live: live ? { id: live.id, publishedAt: live.publishedAt.toISOString(), rebuildStatus: null } : null };
  // Titles are needed for the list, and for Marseille lines in the pending list of either deck.
  const titles = marseille || pending.some((k) => k.startsWith(MARSEILLE_PREFIX)) ? await marseilleTitles(db, locale) : null;
  const prefix = marseille ? MARSEILLE_PREFIX : "";
  const changed = new Set(pending.flatMap((k) => { const s = splitMeaningKey(k); return s && s.deck === deck ? [s.cardId] : []; }));
  // Both names on every card, so the library can be searched in either language.
  // Astro lists its own 78. La Foundre and Le Consultant are edited under Astro Marseille only: Medieval Feathers
  // logs read their "marseille." keys. Marseille lists them with the Majors.
  const library = marseille ? deckCards(deck) : allCards;
  const numeral = (c: (typeof library)[number]) => (marseille ? deckNumeral(deck, c) : c.numeral);
  const shown = (id: string) => titles?.get(id) ?? cardName(id, locale);
  const inList = (id: string) => (marseille ? shown(id) : cardName(id, locale));
  const cards = library.map((c) => ({ id: c.id, name: inList(c.id), english: c.name, chinese: cardName(c.id, "zh"), numeral: numeral(c), group: c.suit ?? "majors", draft: changed.has(c.id) }));
  const card = library.find((c) => c.id === cardId) ?? library[0]!;
  const meaning = marseille ? marseilleMeaningIn(card.id, locale) : meaningIn(card.id, locale);
  const englishMeaning = marseille ? marseilleMeaning(card.id) : getMeaning(card.id);
  const fields: CardField[] = MEANING_FIELDS.flatMap((f) => {
    const text = fieldText(meaning, f.field);
    if (text === undefined) return [];
    const key = `${prefix}${card.id}.${f.field}`;
    return [{ key, field: f.field, label: f.label, max: f.max, default: text, draft: drafts[key] ?? null, live: published[key] ?? null, ...(locale === "en" ? {} : { english: fieldText(englishMeaning, f.field) }) }];
  });
  // Pending covers both decks, since one publish carries both. Marseille lines say so.
  // The extras stay known so an old unprefixed draft of them still shows its name.
  const known = new Set([...allCards, ...deckExtras].map((c) => c.id));
  const name = (id: string, of: ScreenDeck) => (known.has(id) ? (of === "astro_marseille" ? shown(id) : cardName(id, locale)) : id);
  return {
    deck,
    cards,
    card: { id: card.id, name: inList(card.id), numeral: numeral(card) },
    fields,
    pending: pending.map((key) => {
      const s = splitMeaningKey(key)!;
      const label = MEANING_FIELDS.find((f) => f.field === s.field)?.label ?? s.field;
      if (s.deck === "astro_oracle") return { key, title: oraclePendingTitle(s.cardId, s.field, locale) };
      return { key, title: `${s.deck === "astro_marseille" ? "Astro Marseille · " : ""}${name(s.cardId, s.deck)} · ${label}` };
    }),
    live: live ? { id: live.id, publishedAt: live.publishedAt.toISOString(), rebuildStatus: null } : null,
    history: await historyRows(db, "meanings", locale)
  };
}

/** A pending Astro Oracle line's title: "Astro Oracle · Patience · Message". */
function oraclePendingTitle(cardId: string, field: string, locale: Locale): string {
  const label = ORACLE_FIELDS.find((f) => f.field === field)?.label ?? field;
  return `Astro Oracle · ${isOracleCard(cardId) ? oracleName(cardId, locale) : cardId} · ${label}`;
}

/**
 * The Card library for Astro Oracle (guidance card, spec 2026-12-09 §9): its 52 cards by set, and one card's four
 * fields (keywords, message, as the theme, as the advice) under "oracle." keys. Owner only, like every meaning.
 */
async function oracleScreen(db: Db, cardId: string, locale: Locale, drafts: Record<string, string>, published: Record<string, string>, pending: string[]) {
  const changed = new Set(pending.flatMap((k) => { const s = splitMeaningKey(k); return s?.deck === "astro_oracle" ? [s.cardId] : []; }));
  const cards = oracleCards.map((c) => ({ id: c.id, name: locale === "zh" ? c.nameZh : c.name, english: c.name, chinese: c.nameZh, numeral: String(c.number).padStart(2, "0"), group: c.set, draft: changed.has(c.id) }));
  const card = oracleCards.find((c) => c.id === cardId) ?? oracleCards[0]!;
  const meaning = oracleMeaningIn(card.id, locale);
  const english = oracleMeaning(card.id);
  const fields: CardField[] = ORACLE_FIELDS.map((f) => {
    const key = `${ORACLE_PREFIX}${card.id}.${f.field}`;
    return { key, field: f.field as MeaningField, label: f.label, max: f.max, default: oracleFieldText(meaning, f.field), draft: drafts[key] ?? null, live: published[key] ?? null, ...(locale === "en" ? {} : { english: oracleFieldText(english, f.field) }) };
  });
  const titles = pending.some((k) => k.startsWith(MARSEILLE_PREFIX)) ? await marseilleTitles(db, locale) : null;
  return {
    deck: "astro_oracle" as const,
    cards,
    card: { id: card.id, name: oracleName(card.id, locale), numeral: String(card.number).padStart(2, "0") },
    fields,
    pending: pending.map((key) => {
      const s = splitMeaningKey(key)!;
      if (s.deck === "astro_oracle") return { key, title: oraclePendingTitle(s.cardId, s.field, locale) };
      const label = MEANING_FIELDS.find((f) => f.field === s.field)?.label ?? s.field;
      const known = s.deck === "astro_marseille" ? (titles?.get(s.cardId) ?? s.cardId) : (() => { try { return cardName(s.cardId, locale); } catch { return s.cardId; } })();
      return { key, title: `${s.deck === "astro_marseille" ? "Astro Marseille · " : ""}${known} · ${label}` };
    }),
    history: await historyRows(db, "meanings", locale)
  };
}

export interface LegalItem {
  kind: LegalKind;
  key: `legal.${LegalKind}`;
  label: string;
  where: string;
  default: string;
  draft: string | null;
  live: string | null;
  pending: boolean;
}

/** The Legal tab: the three pages, and the selected page's live version and history (each page publishes alone). */
export async function legalScreen(db: Db, page: LegalKind) {
  const items: LegalItem[] = [];
  let live: LiveVersion | null = null;
  for (const kind of LEGAL_KINDS) {
    const key = `legal.${kind}` as const;
    const e = catalogue[key];
    const [drafts, version] = await Promise.all([draftsOf(db, kind), liveOf(db, kind)]);
    const published = version?.snapshot ?? {};
    items.push({ kind, key, label: e.label, where: e.where, default: e.default, draft: drafts[key] ?? null, live: published[key] ?? null, pending: pendingKeys(drafts, published).length > 0 });
    if (kind === page && version) live = { id: version.id, publishedAt: version.publishedAt.toISOString(), rebuildStatus: null };
  }
  return { items, live, history: await historyRows(db, page) };
}
