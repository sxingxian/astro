import { confirmPasses, passView, startPassCheckout, activePass } from "@astro/app-core/paid/pass";
import { clearDaysFrom, clearMarks, clearProfile, clearRecordsFrom, learnedFor, listDays, markSchema, marksOn, methodsOf, nextChangeAt, openProfile, pickMask, readDay, readMarks, readProfileRow, recordMark, saveDay, saveRecord, saveSchema, sealProfile, tasteFor, toProfile, weightsFor, writeMark, writeProfile } from "@astro/app-core/numbers";
import type { AnyDb } from "@astro/db";
import { localDay } from "@astro/draw";
import { dateNumbers, parseYmd, patternNumbers, personalNumbers, type PersonalResult } from "@astro/numbers";
import { getSetting } from "@astro/server";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { fail, failure, mutation } from "../mutate";
import { countryOf, stripeOf } from "./ask";

/** Saving and reading need the switch on and both keys set; turning off works whenever the data key is set. */
async function closed(c: C, needSwitch: boolean): Promise<Response | null> {
  const env = c.get("env");
  if (!env.numbersKey || (needSwitch && !env.numbersSeed)) return fail(c, 503, "numbers_unavailable");
  if (needSwitch && !(await getSetting(c.get("db")(), "numbers_enabled"))) return fail(c, 404, "not_found");
  return null;
}

/**
 * The person's whole day: kept the first time it's opened, so it never changes mid-day and the CPU is spent once.
 * Their "Feels right" marks from earlier days shape it. Null when there are no details (or a birth date after `today`,
 * which only a time-zone change can cause).
 */
async function dayOf(c: C, db: AnyDb, uid: string, sealedProfile: Uint8Array, today: string, tz: string): Promise<PersonalResult | null> {
  const env = c.get("env");
  const weights = await weightsFor(db, today, tz);
  const kept = await readDay(db, env.numbersKey!, uid, today, weights.tag);
  if (kept) return kept;
  const [profile, { marks, learn }] = await Promise.all([openProfile(env.numbersKey!, uid, sealedProfile), learnedFor(db, env.numbersKey!, uid, today)]);
  if (profile.birth > today) return null;
  const day = await personalNumbers({ userId: uid, profile, today, key: env.numbersSeed!, weights: weights.personal, taste: tasteFor(marks, today), learn });
  await saveDay(db, env.numbersKey!, uid, day, weights.tag);
  // The 2-year record (pattern numbers, which reached the top 5); never shown in the app.
  await saveRecord(db, env.numbersKey!, uid, day, patternNumbers(parseYmd(profile.birth)!, parseYmd(today)!));
  return day;
}

/**
 * Numbers, Part A (spec 2026-12-09-numbers): the person's own details and the free number of the day. Every number
 * has the same chance in any draw; nothing here says or implies otherwise. Birth details are never logged.
 */
export function numbersRoutes(app: App) {
  app.get("/numbers/me", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const row = await readProfileRow(c.get("db")(), w.uid);
      const next = nextChangeAt(row, c.get("now")());
      c.header("cache-control", "no-store");
      if (!row?.sealed) return c.json({ profile: null, nextChangeAt: next?.toISOString() ?? null });
      const [profile, marks] = await Promise.all([openProfile(c.get("env").numbersKey!, w.uid, row.sealed), readMarks(c.get("db")(), c.get("env").numbersKey!, w.uid)]);
      return c.json({ profile, savedAt: row.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null, taste: marks.length > 0 });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.put(
    "/numbers/me",
    mutation(saveSchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      const now = new Date(c.get("now")());
      if (body.birth > localDay(now, user.tz)) return fail(c, 400, "invalid_input");
      const db = c.get("db")();
      const sealed = await sealProfile(c.get("env").numbersKey!, user.uid, toProfile(body));
      const saved = await writeProfile(db, user.uid, sealed, now);
      const next = nextChangeAt(saved ?? (await readProfileRow(db, user.uid)), now.getTime());
      if (!saved) return fail(c, 409, "change_limit", { nextChangeAt: next?.toISOString() ?? null });
      // Today's stored numbers were worked out from the old details, and today's marks were on those numbers.
      const today = localDay(now, user.tz);
      await clearDaysFrom(db, user.uid, today);
      await clearMarks(db, c.get("env").numbersKey!, user.uid, today);
      await clearRecordsFrom(db, user.uid, today);
      return c.json({ ok: true, savedAt: saved.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null });
    })
  );

  app.delete(
    "/numbers/me",
    mutation(z.object({}), async (c, { user }) => {
      const shut = await closed(c, false);
      if (shut) return shut;
      await clearProfile(c.get("db")(), user.uid);
      return c.json({ ok: true });
    })
  );

  /** The free view: the number of the day and the Personal Day it rests on. Nothing else leaves this route. */
  app.get("/numbers/today", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const today = localDay(new Date(c.get("now")()), w.tz);
      const row = await readProfileRow(db, w.uid);
      c.header("cache-control", "no-store");
      if (!row?.sealed) return fail(c, 404, "no_profile");
      // The whole day is worked out once and kept (as for the pass), so the free pick and the lists never disagree.
      const day = await dayOf(c, db, w.uid, row.sealed, today, w.tz);
      if (!day) return fail(c, 404, "no_profile");
      // Free (owner, 10 Dec): the number of the day and the #5 of each list (and the person's marks on those), nothing else.
      const four = day.fourDigit[4]!;
      const set = day.sets[4]!;
      const on = marksOn(await readMarks(db, c.get("env").numbersKey!, w.uid), today);
      return c.json({ version: day.version, date: day.date, numberOfTheDay: day.numberOfTheDay, personalDay: day.core.personalDay, freePick: { fourDigit: four.value, set: { main: set.main, extra: set.extra }, marks: { fourDigit: on.four[5] ?? 0, set: on.sets[5] ?? 0 } } });
    } catch (e) {
      return failure(c, e);
    }
  });

  /**
   * "Feels right" / "Not for me" on one of today's picks (vote 0 takes it back). Ranks 1–4 need a pass; #5 is the free
   * pick. Shapes the person's lists from tomorrow; it changes nothing about any draw.
   */
  app.post(
    "/numbers/mark",
    mutation(markSchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const env = c.get("env");
      const today = localDay(new Date(c.get("now")()), user.tz);
      const row = await readProfileRow(db, user.uid);
      if (!row?.sealed) return fail(c, 404, "no_profile");
      if (body.rank < 5 && !(await activePass(db, user.uid, today))) return fail(c, 402, "pass_needed");
      // Only a pick the person was shown today: the kept day (with today's points) must exist.
      const day = await readDay(db, env.numbersKey!, user.uid, today, (await weightsFor(db, today, user.tz)).tag);
      const mask = day ? pickMask(day, body.format, body.rank) : null;
      if (mask === null) return fail(c, 409, "no_day");
      // A mark on one of today's pattern numbers also teaches that method, for this person and in the weekly counts.
      const profile = await openProfile(env.numbersKey!, user.uid, row.sealed);
      // Only a pick that got a pattern bonus counts (a day kept before the methods changed may hold another method's number).
      const pick = body.format === "four" ? day!.fourDigit[body.rank - 1]! : null;
      const methods = pick?.pattern ? methodsOf(patternNumbers(parseYmd(profile.birth)!, parseYmd(today)!), pick.value) : 0;
      const { marks, before } = await writeMark(db, env.numbersKey!, user.uid, today, body.format, body.rank, body.vote, mask, methods);
      await recordMark(db, env.numbersKey!, user.uid, today, methods, body.vote, before);
      const on = marksOn(marks, today);
      // The free pick's answer carries only its own two marks (named like the free view's fields).
      return c.json(body.rank < 5 ? { ok: true, marks: on } : { ok: true, freeMarks: { fourDigit: on.four[5] ?? 0, set: on.sets[5] ?? 0 } });
    })
  );

  /** "Reset my taste": every mark goes; tomorrow's lists stop leaning on them. */
  app.delete(
    "/numbers/taste",
    mutation(z.object({}), async (c, { user }) => {
      const shut = await closed(c, false);
      if (shut) return shut;
      await clearMarks(c.get("db")(), c.get("env").numbersKey!, user.uid);
      return c.json({ ok: true });
    })
  );

  /** The Daily pass: the active one and what's for sale. Sold only while Numbers is on (Zi Wei joins in its Part C). */
  app.get("/pass", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const env = c.get("env");
      const db = c.get("db")();
      const now = new Date(c.get("now")());
      const stripeFor = stripeOf(c, env);
      // Back from Stripe: ask Stripe directly rather than wait for the webhook.
      if (c.req.query("back") && stripeFor) await confirmPasses(db, stripeFor, w.uid, now);
      c.header("cache-control", "no-store");
      return c.json(await passView(db, w.uid, countryOf(c), w.tz, now, stripeFor));
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/pass/checkout",
    mutation(z.object({ days: z.union([z.literal(14), z.literal(30)]) }), async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      // Stripe sends the receipt to this address, so it must be the person's own.
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const env = c.get("env");
      const out = await startPassCheckout(
        { db: c.get("db")(), now: new Date(c.get("now")()), stripeFor: stripeOf(c, env), appUrl: env.APP_URL },
        { userId: user.uid, email: user.email, days: body.days, country: countryOf(c), tz: user.tz }
      );
      return out.outcome === "paused" ? fail(c, 409, "paused") : c.json(out);
    })
  );

  /** Everything the Daily pass opens for today. The pass is checked here on every call; 402 without one. */
  app.get("/numbers/today/full", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const env = c.get("env");
      const today = localDay(new Date(c.get("now")()), w.tz);
      c.header("cache-control", "no-store");
      const [pass, row] = await Promise.all([activePass(db, w.uid, today), readProfileRow(db, w.uid)]);
      if (!pass) return fail(c, 402, "pass_needed");
      if (!row?.sealed) return fail(c, 404, "no_profile");
      const result = await dayOf(c, db, w.uid, row.sealed, today, w.tz);
      if (!result) return fail(c, 404, "no_profile");
      return c.json({ pass, ...result, marks: marksOn(await readMarks(db, env.numbersKey!, w.uid), today) });
    } catch (e) {
      return failure(c, e);
    }
  });

  /** The days this person opened with a pass, up to 90 back: the number of the day and each list's #1. */
  app.get("/numbers/history", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const today = localDay(new Date(c.get("now")()), w.tz);
      c.header("cache-control", "no-store");
      if (!(await activePass(db, w.uid, today))) return fail(c, 402, "pass_needed");
      const days = await listDays(db, c.get("env").numbersKey!, w.uid, today);
      return c.json({ days: days.map((d) => ({ date: d.date, numberOfTheDay: d.numberOfTheDay, personalDay: d.core.personalDay, fourDigit: d.fourDigit[0] ?? null, set: d.sets[0] ?? null })) });
    } catch (e) {
      return failure(c, e);
    }
  });

  /** Numbers for the date (N9): from the date alone, the same for everyone. Pass only; today to 6 days ahead. */
  app.get("/numbers/date/:date", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const today = localDay(new Date(c.get("now")()), w.tz);
      const date = c.req.param("date");
      const last = new Date(Date.parse(`${today}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseYmd(date) || date < today || date > last) return fail(c, 400, "invalid_input");
      c.header("cache-control", "no-store");
      if (!(await activePass(db, w.uid, today))) return fail(c, 402, "pass_needed");
      const weights = await weightsFor(db, today, w.tz);
      return c.json(await dateNumbers({ date, key: c.get("env").numbersSeed!, weights: weights.date }));
    } catch (e) {
      return failure(c, e);
    }
  });
}
