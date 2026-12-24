import { dueCheckInsQuery, dueCheckInsShape } from "@astro/app-core/check-ins";
import { deckOfferedSql, drawChoiceQuery, drawDeckShape, guidanceOfferedSql, isOffered, readModeOf } from "@astro/app-core/deck-choice";
import { liveFresh, liveSnapshot, PREVIEW_ID, previewLive, previewSnapshot, READ_TIMEOUT_MS, rememberLive, withTimeout } from "@astro/app-core/copy";
import { existingGuestHash } from "@astro/app-core/draw/guest";
import { findTodayQuery, findTodayShape, getReadingQuery, getReadingShape, type Actor } from "@astro/app-core/draw/service";
import { decodeCursor, isMonth, journalMonthsQuery, listReadingsQuery, listReadingsShape, mergeJournal, MONTH_LIMIT, noteQuery, unfinishedPaidQuery, waitingPaidQuery } from "@astro/app-core/journal";
import { ziweiJournalQuery, ziweiJournalShape, ziweiMonthsQuery } from "@astro/app-core/ziwei-journal";
import { loadLegalWithDetails } from "@astro/app-core/legal-tokens";
import { drawnByQuery, drawnByShape } from "@astro/app-core/paid/reader/checkout";
import { makeMaintenanceCheck, NOT_PAUSED, readMaintenanceWith, readSiteStateWith, type MaintenanceState } from "@astro/app-core/maintenance";
import { computePatterns } from "@astro/app-core/patterns";
import { readerStatusQuery, readerStatusShape } from "@astro/app-core/readers";
import { guestSeasons, seasonsQuery, seasonsShape } from "@astro/app-core/seasons";
import { isTimeZone, localDay } from "@astro/draw";
import { catalogue, defaultFor, type Locale } from "@astro/copy";
import { zh } from "@astro/copy/zh";
import { desc, eq, rowsOf, runBatch, schema } from "@astro/db";
import { getSetting } from "@astro/server";
import { localeOf, who, type App, type C } from "../context";
import { fail, failure } from "../mutate";

// The maintenance flag, read at most once per isolate per MAINTENANCE_CACHE_SECONDS (as the Next.js app does).
let maintenanceDb: Parameters<typeof readMaintenanceWith>[0] | null = null;
const isPaused = makeMaintenanceCheck<MaintenanceState>(() => readMaintenanceWith(maintenanceDb!), NOT_PAUSED);

/** Paused: every API call answers 503 with the notice, except health, the landing build's wording and auth links. */
export async function maintenance(c: C): Promise<MaintenanceState> {
  maintenanceDb = c.get("db")();
  return isPaused(c.get("env").MAINTENANCE_CACHE_SECONDS, 1500);
}

// Whether Zi Wei Dou Shu is switched on (the Chart tab), cached like the maintenance flag and read with it.
let ziweiDb: Parameters<typeof getSetting>[0] | null = null;
const isZiweiOn = makeMaintenanceCheck<boolean>(() => getSetting(ziweiDb!, "ziwei_enabled"), false);

// Whether Numbers is switched on (the Numbers tab), the same way.
let numbersDb: Parameters<typeof getSetting>[0] | null = null;
const isNumbersOn = makeMaintenanceCheck<boolean>(() => getSetting(numbersDb!, "numbers_enabled"), false);

/** The Numbers tab shows only when the owner switched Numbers on and both its keys are set. */
async function numbersOn(c: C): Promise<boolean> {
  const env = c.get("env");
  if (!env.numbersKey || !env.numbersSeed) return false;
  numbersDb = c.get("db")();
  return isNumbersOn(env.MAINTENANCE_CACHE_SECONDS, 1500);
}

/** The Chart tab shows only when the owner switched Zi Wei on and the data key is set. */
async function ziweiOn(c: C): Promise<boolean> {
  if (!c.get("env").ziweiKey) return false;
  ziweiDb = c.get("db")();
  return isZiweiOn(c.get("env").MAINTENANCE_CACHE_SECONDS, 1500);
}

const previewOf = (c: C) => {
  const id = c.req.query("astro-preview");
  return id && PREVIEW_ID.test(id) ? id : null;
};

/**
 * On a fresh isolate, fills the wording (both languages) and maintenance caches with one query instead of five. It
 * doesn't need to know the person's language, so it runs beside the sign-in check.
 */
async function primeSiteState(c: C): Promise<void> {
  if (previewOf(c)) return; // a preview reads its drafts anyway
  const fresh = (["en", "zh"] as const).every((l) => liveFresh("app", l) && liveFresh("meanings", l));
  if (fresh && isPaused.fresh(c.get("env").MAINTENANCE_CACHE_SECONDS) && isZiweiOn.fresh(c.get("env").MAINTENANCE_CACHE_SECONDS) && isNumbersOn.fresh(c.get("env").MAINTENANCE_CACHE_SECONDS)) return;
  try {
    const s = await withTimeout(readSiteStateWith(c.get("db")()), READ_TIMEOUT_MS);
    for (const l of ["en", "zh"] as const) {
      rememberLive("app", s[l].app, l);
      rememberLive("meanings", s[l].meanings, l);
    }
    isPaused.remember(s.maintenance);
    isZiweiOn.remember(s.ziwei);
    isNumbersOn.remember(s.numbers);
  } catch (e) {
    // Each read below then tries on its own, with its own fallback.
    console.error("site state unavailable", e instanceof Error ? e.name : "error");
  }
}

async function wordingFor(c: C, kind: "app" | "meanings", locale: Locale) {
  const db = c.get("db")();
  return (await previewSnapshot(db, kind, previewOf(c), locale)) ?? (await liveSnapshot(db, kind, true, locale));
}

const signedOut = (c: C) => fail(c, 401, "signed_out");

/** The reads behind each screen: at most one database request each (a batch), or none when cached. */
export function readRoutes(app: App) {
  /** Who is signed in, their language, its published wording (app and card meanings) and whether the app is paused. */
  app.get("/session", async (c) => {
    const [w, previewing] = await Promise.all([who(c), previewLive(c.get("db")(), previewOf(c)), primeSiteState(c)]);
    // A preview shows its drafts in their own language, whatever the viewer's is.
    const locale = previewing ?? localeOf(c, w);
    const preview = previewing !== null;
    const [app, meanings, paused, ziwei, numbers] = await Promise.all([wordingFor(c, "app", locale), wordingFor(c, "meanings", locale), maintenance(c), ziweiOn(c), numbersOn(c)]);
    // The pause notice in the person's language (the flag and English notice are shared by every request).
    const notice = locale === "en" ? paused : { ...paused, title: app["app.maintenance.title"] ?? defaultFor(catalogue["app.maintenance.title"], locale, zh), body: app["app.maintenance.body"] ?? defaultFor(catalogue["app.maintenance.body"], locale, zh) };
    return c.json({
      user: w ? { id: w.uid, email: w.email, emailVerified: w.emailVerified, twoFactor: w.twoFactor, reader: w.reader, timeZone: w.tz } : null,
      locale,
      wording: { app, meanings },
      maintenance: notice,
      preview,
      // Public settings the pages need (they are static files and can't read the Worker's vars).
      config: { turnstileMode: c.get("env").TURNSTILE_MODE, turnstileSiteKey: c.get("env").PUBLIC_TURNSTILE_SITE_KEY },
      // Zi Wei Dou Shu's Chart tab and the Numbers tab (each switched on in the portal).
      features: { ziwei, numbers }
    });
  });

  app.get("/today", async (c) => {
    const w = await who(c);
    const now = new Date(c.get("now")());
    if (!w) {
      // Signed out: Today still shows a guest's one-card reading from their guest cookie.
      const guestHash = await existingGuestHash(c.req.raw.headers);
      const one = guestHash ? findTodayShape(await findTodayQuery(c.get("db")(), { kind: "guest", guestHash, ipHash: "", timeZone: "UTC" }, "one"), now) : null;
      const tz = c.req.query("tz") ?? "";
      const seasons = await guestSeasons(c.get("db")(), isTimeZone(tz) ? tz : "UTC", now);
      // Guests always draw the Astro deck.
      return c.json({ signedIn: false, one, three: null, due: [], recent: [], reader: null, seasons, addBirthday: false, deck: "astro" });
    }
    const db = c.get("db")();
    const actor: Actor = { kind: "user", userId: w.uid, timeZone: w.tz };
    const [one, three, oracleOne, oracleThree, sao, mbs, paths, due, recent, reader, paid, seasons, deck] = await runBatch(db, [
      findTodayQuery(db, actor, "one"),
      findTodayQuery(db, actor, "three"),
      findTodayQuery(db, actor, "oracle_one"),
      findTodayQuery(db, actor, "oracle_three"),
      findTodayQuery(db, actor, "sao"),
      findTodayQuery(db, actor, "mbs"),
      findTodayQuery(db, actor, "paths"),
      dueCheckInsQuery(db, w.uid, now),
      listReadingsQuery(db, w.uid, { limit: 3 }),
      readerStatusQuery(db, w.uid),
      unfinishedPaidQuery(db, w.uid),
      seasonsQuery(db, w.uid, w.tz, now),
      drawChoiceQuery(db, w.uid)
    ] as const);
    return c.json({
      signedIn: true,
      one: findTodayShape(one, now),
      three: findTodayShape(three, now),
      due: dueCheckInsShape(due),
      recent: listReadingsShape(recent, 3).items,
      reader: readerStatusShape(reader),
      paid: paid[0] ?? null,
      ...seasonsShape(seasons, w.tz, now),
      // The deck the person's next draw is shuffled from (today's readings keep their own).
      deck: drawDeckShape(deck),
      // The guidance card choice on Today: shown only while the owner offers it (spec 2026-12-09 §6.1).
      guidance: { offered: isOffered(deck[0]?.guidanceOffered), choice: deck[0]?.guidanceRole ?? "advice" },
      // The three ways to read (spec 2026-12-20 §4): the one Today shows, and today's oracle readings.
      read: { mode: readModeOf(deck[0]?.readMode, isOffered(deck[0]?.guidanceOffered), isOffered(deck[0]?.oracleOffered)), oracleOffered: isOffered(deck[0]?.oracleOffered) },
      oracleOne: findTodayShape(oracleOne, now),
      oracleThree: findTodayShape(oracleThree, now),
      // Professional spreads (professional reader plan, Part 5): today's, one of each a day.
      spreads: { sao: findTodayShape(sao, now), mbs: findTodayShape(mbs, now), paths: findTodayShape(paths, now) }
    });
  });

  app.get("/journal", async (c) => {
    const w = await who(c);
    if (!w) return signedOut(c);
    const f = c.req.query("filter");
    const filter = f === "one" || f === "three" || f === "oracle" || f === "paid" || f === "own" || f === "ziwei" ? f : "all";
    const db = c.get("db")();
    const cursor = c.req.query("cursor") ?? undefined;
    // Zi Wei entries and readings (Part C3) join "All" and have their own filter, in the same one batch.
    const zw = filter === "all" || filter === "ziwei";
    const draws = filter === "ziwei" ? "none" : filter;
    // The calendar (Horizon, stage 3): one whole month, "now" being this month where the person is, and the months with something in them.
    const asked = c.req.query("month");
    if (asked) {
      const today = localDay(new Date(c.get("now")()), w.tz);
      const month = isMonth(asked) ? asked : today.slice(0, 7);
      const [list, waiting, ziwei, months, zwMonths] = await runBatch(db, [listReadingsQuery(db, w.uid, { filter: draws, month, limit: MONTH_LIMIT }), waitingPaidQuery(db, w.uid), ziweiJournalQuery(db, w.uid, null, zw ? MONTH_LIMIT : -1, month), journalMonthsQuery(db, w.uid, draws), ziweiMonthsQuery(db, w.uid)] as const);
      const has = new Set([...months.map((m) => m.month), ...(zw ? rowsOf<{ month: string }>(zwMonths).map((m) => m.month) : [])]);
      return c.json({ month, today, months: [...has].sort(), items: mergeJournal(list, zw ? ziweiJournalShape(rowsOf(ziwei)) : [], MONTH_LIMIT).items, waiting: waiting.filter((r) => r.service !== "ziwei").map((r) => ({ id: r.id, spread: r.spread, service: r.service, question: r.question, status: r.status, kind: r.kind })) }); // Zi Wei ones are in the month itself
    }
    const [list, waiting, ziwei] = await runBatch(db, [listReadingsQuery(db, w.uid, { filter: draws, cursor }), waitingPaidQuery(db, w.uid), ziweiJournalQuery(db, w.uid, zw ? decodeCursor(cursor) : null, zw ? 20 : -1)] as const);
    const page = mergeJournal(list, zw ? ziweiJournalShape(rowsOf(ziwei)) : []);
    // Readings waiting for their cards are listed above the first page only.
    return c.json({ ...page, waiting: cursor ? [] : waiting.map((r) => ({ id: r.id, spread: r.spread, question: r.question, status: r.status, kind: r.kind })) });
  });

  app.get("/patterns", async (c) => {
    const w = await who(c);
    if (!w) return signedOut(c);
    const r = c.req.query("range");
    const range = r === "90d" || r === "all" ? r : "30d";
    return c.json(await computePatterns(c.get("db")(), w.uid, range, new Date(c.get("now")())));
  });

  /** A reading (members and guests), with the member's note. */
  app.get("/reading/:id", async (c) => {
    try {
      const w = await who(c);
      const guestHash = w ? null : await existingGuestHash(c.req.raw.headers);
      const actor: Actor | null = w ? { kind: "user", userId: w.uid, timeZone: w.tz } : guestHash ? { kind: "guest", guestHash, ipHash: "", timeZone: "UTC" } : null;
      if (!actor) return fail(c, 404, "not_found");
      const db = c.get("db")();
      const id = c.req.param("id");
      if (!w) return c.json({ reading: getReadingShape(await getReadingQuery(db, actor, id)), note: null, drawnBy: null });
      const [reading, note, drawnBy] = await runBatch(db, [getReadingQuery(db, actor, id), noteQuery(db, w.uid, id), drawnByQuery(db, w.uid, id)] as const);
      // A reader who drew for the person: Verify says who, and that a physical deck can't be checked.
      return c.json({ reading: getReadingShape(reading), note: note[0]?.body ?? null, drawnBy: drawnByShape(drawnBy) });
    } catch (e) {
      return failure(c, e);
    }
  });

  // The physical deck the log forms start on: the one this person last logged a draw with.
  app.get("/log-deck", async (c) => {
    const w = await who(c);
    if (!w) return signedOut(c);
    const [row] = await c.get("db")().select({ deck: schema.user.logDeck, oracleDeck: schema.user.oracleDeckName, guidanceOffered: guidanceOfferedSql }).from(schema.user).where(eq(schema.user.id, w.uid));
    // The name of the person's own oracle deck, last typed with a guidance card, and whether Astro Oracle is offered
    // (spec 2026-12-09 §6.5): a typed card is always allowed, as it records the person's own cards.
    return c.json({ deck: row?.deck ?? "astro", oracleDeck: row?.oracleDeck ?? null, guidanceOffered: isOffered(row?.guidanceOffered) });
  });

  app.get("/account", async (c) => {
    const w = await who(c);
    if (!w) return signedOut(c);
    const db = c.get("db")();
    const [user, sessions, reader] = await runBatch(db, [
      db
        .select({ name: schema.user.name, checkInsEnabled: schema.user.checkInsEnabled, readReversed: schema.user.readReversed, timeZoneChangedAt: schema.user.timeZoneChangedAt, twoFactorEnabled: schema.user.twoFactorEnabled, birthday: schema.user.birthday, birthdaySetAt: schema.user.birthdaySetAt, deck: schema.user.deck, deckOffered: deckOfferedSql })
        .from(schema.user)
        .where(eq(schema.user.id, w.uid))
        .limit(1),
      db
        .select({ id: schema.session.id, userAgent: schema.session.userAgent, createdAt: schema.session.createdAt })
        .from(schema.session)
        .where(eq(schema.session.userId, w.uid))
        .orderBy(desc(schema.session.createdAt))
        .limit(20),
      readerStatusQuery(db, w.uid)
    ] as const);
    const u = user[0];
    if (!u) return signedOut(c);
    return c.json({
      user: { id: w.uid, sessionId: w.sid, email: w.email, name: u.name, timeZone: w.tz, timeZoneChangedAt: u.timeZoneChangedAt, checkInsEnabled: u.checkInsEnabled, readReversed: u.readReversed, twoFactorEnabled: Boolean(u.twoFactorEnabled), birthday: u.birthday, birthdaySetAt: u.birthdaySetAt },
      sessions,
      reader: readerStatusShape(reader).reader,
      // The person's chosen deck (kept while the switch is off) and whether the owner offers the choice.
      deck: u.deck,
      deckOffered: isOffered(u.deckOffered)
    });
  });

  app.get("/check-in/:id", async (c) => {
    const w = await who(c);
    if (!w) return signedOut(c);
    const due = dueCheckInsShape(await dueCheckInsQuery(c.get("db")(), w.uid, new Date(c.get("now")()), 50)).find((d) => d.sessionId === c.req.param("id"));
    return due ? c.json(due) : fail(c, 404, "not_found");
  });

  app.get("/legal/:kind", async (c) => {
    const kind = c.req.param("kind");
    if (kind !== "terms" && kind !== "privacy" && kind !== "guidelines") return fail(c, 404, "not_found"); // guidelines: public, for invitees
    return c.json(await loadLegalWithDetails(c.get("db")(), kind, previewOf(c), new Date(c.get("now")())));
  });
}
