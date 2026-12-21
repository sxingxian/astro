import { clearProfile, firstNameOf, nextChangeAt, openStoredProfile, profileProblems, readProfileRow, refreshProfile, saveSchema, sealProfile, writeProfile } from "@astro/app-core/ziwei";
import { confirmFromStripe } from "@astro/app-core/paid/checkout";
import { activePass, confirmPasses, passView, startPassCheckout } from "@astro/app-core/paid/pass";
import { getEntry, saveEntry, saveEntrySchema } from "@astro/app-core/ziwei-journal";
import { addPerson, addPersonSchema, deletePerson, editPerson, editPersonSchema, listPeople } from "@astro/app-core/ziwei-people";
import { detailSchema, getZiweiReading, listZiweiReadings, startZiweiCheckout, timingSchema, ZIWEI_SCOPES, ziweiOptions } from "@astro/app-core/paid/ziwei";
import { localDay } from "@astro/draw";
import { dayLeanOnWith } from "@astro/meanings/ziwei-day";
import { getSetting } from "@astro/server";
import { referenceChanges, withReference, type ZiweiChart } from "@astro/ziwei";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { fail, failure, mutation } from "../mutate";
import { countryOf, notifyOf, nudge, sendOf, stripeOf } from "./ask";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const today = (c: C) => new Date(c.get("now")()).toISOString().slice(0, 10);

/** Saving and reading need the switch on and the data key set; deleting works whenever the key is set. */
async function closed(c: C, needSwitch: boolean): Promise<Response | null> {
  if (!c.get("env").ziweiKey) return fail(c, 503, "ziwei_unavailable");
  if (needSwitch && !(await getSetting(c.get("db")(), "ziwei_enabled"))) return fail(c, 404, "not_found");
  return null;
}

/**
 * Zi Wei Dou Shu, Part B (spec 2026-12-09 §8): the person's own birth details and chart. The browser works the chart
 * out; nothing here calculates one, logs the details or lets anyone else read them.
 */
export function ziweiRoutes(app: App) {
  app.get("/ziwei/me", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const row = await readProfileRow(c.get("db")(), w.uid);
      const next = nextChangeAt(row, c.get("now")());
      if (!row?.sealed) return c.json({ profile: null, nextChangeAt: next?.toISOString() ?? null });
      const stored = await openStoredProfile(c.get("env").ziweiKey!, w.uid, row.sealed);
      const chart = withReference(stored.chart);
      const profile = { ...stored, chart };
      // A chart saved under older rules is stored again under the current ones, once (owner, 21 Dec 2026). The app
      // shows a one-time note when someone who knows the chart would notice: a star moved or a mark changed.
      let chartUpdated: { moved: string[]; brightness: string[] } | null = null;
      if (chart !== stored.chart) {
        await refreshProfile(c.get("db")(), w.uid, await sealProfile(c.get("env").ziweiKey!, w.uid, profile), `${chart.engine} ${chart.rules}`);
        const changes = referenceChanges(stored.chart, chart);
        if (changes.moved.length || changes.brightness.length) chartUpdated = changes;
      }
      const firstName = await firstNameOf(c.get("db")(), w.uid);
      return c.json({ profile, firstName, savedAt: row.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null, chartUpdated });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.put(
    "/ziwei/me",
    mutation(saveSchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      const problems = profileProblems(body, today(c));
      if (problems.length) return fail(c, 400, "invalid_chart");
      const db = c.get("db")();
      const chart = body.chart as ZiweiChart;
      const now = new Date(c.get("now")());
      const sealed = await sealProfile(c.get("env").ziweiKey!, user.uid, { birth: body.birth, chart });
      const saved = await writeProfile(db, user.uid, sealed, `${chart.engine} ${chart.rules}`, now);
      const next = nextChangeAt(saved ?? (await readProfileRow(db, user.uid)), now.getTime());
      if (!saved) return fail(c, 409, "change_limit", { nextChangeAt: next?.toISOString() ?? null });
      return c.json({ ok: true, savedAt: saved.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null });
    })
  );

  /** The daily insight's Lean on lines, in the person's language: only with a Daily pass for today. */
  app.get("/ziwei/day", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const active = await activePass(c.get("db")(), w.uid, localDay(new Date(c.get("now")()), w.tz));
      if (!active) return fail(c, 402, "no_pass");
      return c.json({ lines: dayLeanOnWith(w.locale), endsOn: active.endsOn });
    } catch (e) {
      return failure(c, e);
    }
  });

  /**
   * The Daily pass from the Chart tab (it's the one Numbers sells too: same prices, same passes). Here it needs Zi Wei
   * on, not Numbers; back from Stripe, the person returns to Chart.
   */
  app.get("/ziwei/pass", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      const env = c.get("env");
      const db = c.get("db")();
      const now = new Date(c.get("now")());
      const stripeFor = stripeOf(c, env);
      if (c.req.query("back") && stripeFor) await confirmPasses(db, stripeFor, w.uid, now);
      c.header("cache-control", "no-store");
      return c.json(await passView(db, w.uid, countryOf(c), w.tz, now, stripeFor));
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/ziwei/pass/checkout",
    mutation(z.object({ days: z.union([z.literal(14), z.literal(30)]) }), async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      // Stripe sends the receipt to this address, so it must be the person's own.
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const env = c.get("env");
      const out = await startPassCheckout(
        { db: c.get("db")(), now: new Date(c.get("now")()), stripeFor: stripeOf(c, env), appUrl: env.APP_URL },
        { userId: user.uid, email: user.email, days: body.days, country: countryOf(c), tz: user.tz, from: "chart" }
      );
      return out.outcome === "paused" ? fail(c, 409, "paused") : c.json(out);
    })
  );

  /** Zi Wei AI readings (Part C2): prices and whether one can be bought now. */
  app.get("/ziwei/ask", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      return c.json(await ziweiOptions(c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, c.get("env"))));
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/ziwei/checkout",
    mutation(
      z.object({ scope: z.enum(ZIWEI_SCOPES), question: z.string().trim().max(280).default(""), timing: timingSchema, detail: detailSchema.nullable().default(null), kind: z.enum(["ai", "reader"]).default("ai"), readerId: z.string().min(1).max(64).nullable().default(null), personId: z.string().max(64).nullable().default(null) }),
      async (c, { user, body }) => {
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const shut = await closed(c, true);
      if (shut) return shut;
      const env = c.get("env");
      const result = await startZiweiCheckout(
        { db: c.get("db")(), stripeFor: stripeOf(c, env), appUrl: env.APP_URL, now: new Date(c.get("now")()), ziweiKey: env.ziweiKey! },
        { userId: user.uid, email: user.email, scope: body.scope, question: body.question, timing: body.timing, detail: body.detail, country: countryOf(c), tz: user.tz, locale: user.locale, kind: body.kind, readerId: body.readerId, personId: body.personId }
      );
      return "url" in result ? c.json(result) : fail(c, 409, result.refused);
      }
    )
  );

  app.get("/ziwei/readings", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      return c.json({ readings: await listZiweiReadings(c.get("db")(), w.uid) });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.get("/ziwei/reading/:id", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const db = c.get("db")();
      const env = c.get("env");
      const id = c.req.param("id");
      let view = await getZiweiReading(db, w.uid, id, env.ziweiKey);
      if (!view) return fail(c, 404, "not_found");
      const stripeFor = stripeOf(c, env);
      // Back from Stripe before its webhook: settle the payment now (as tarot readings do).
      if (view.status === "awaiting_payment" && stripeFor) {
        await confirmFromStripe({ db, stripeFor, send: sendOf(env), notify: notifyOf(c, env), now: new Date(c.get("now")()) }, id);
        view = (await getZiweiReading(db, w.uid, id, env.ziweiKey)) ?? view;
      }
      if (view.status !== "ready" && view.status !== "refunded" && view.status !== "expired") await nudge(c, env);
      return c.json(view);
    } catch (e) {
      return failure(c, e);
    }
  });

  /** Saves this month's reading (the Chart page does, once a month) or today's daily insight (the person taps Save). */
  app.post(
    "/ziwei/journal",
    mutation(saveEntrySchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      const db = c.get("db")();
      const now = new Date(c.get("now")());
      const today = localDay(now, user.tz);
      // A day is saved only by someone whose pass covers it.
      if (body.kind === "day" && !(await activePass(db, user.uid, today))) return fail(c, 402, "no_pass");
      const out = await saveEntry(db, user.uid, body, today, now);
      return out === "bad_day" ? fail(c, 400, "invalid_input") : c.json({ ok: true, saved: out === "saved" });
    })
  );

  /** A saved entry, with a day's Lean on line (it was paid for, so it stays readable after the pass ends). */
  app.get("/ziwei/entry/:id", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const e = await getEntry(c.get("db")(), w.uid, c.req.param("id"));
      if (!e) return fail(c, 404, "not_found");
      return c.json({ ...e, leanOn: e.kind === "day" ? dayLeanOnWith(w.locale)[e.data.palace] : null });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.delete(
    "/ziwei/me",
    mutation(z.object({}), async (c, { user }) => {
      const shut = await closed(c, false);
      if (shut) return shut;
      await clearProfile(c.get("db")(), user.uid);
      return c.json({ ok: true });
    })
  );

  /**
   * Part 6: charts kept for other people, with the account holder's tick that they have permission. Same checks as the
   * person's own chart; the limits (5 kept, 10 adds in 30 days) are the database's. Never shared with anyone else.
   */
  app.get("/ziwei/people", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const shut = await closed(c, true);
      if (shut) return shut;
      c.header("cache-control", "no-store");
      return c.json({ people: await listPeople(c.get("db")(), c.get("env").ziweiKey!, w.uid, new Date(c.get("now")())) });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/ziwei/people",
    mutation(addPersonSchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      if (profileProblems(body, today(c)).length) return fail(c, 400, "invalid_chart");
      const out = await addPerson(c.get("db")(), c.get("env").ziweiKey!, user.uid, { ...body, chart: body.chart as ZiweiChart }, new Date(c.get("now")()));
      if (out === "full") return fail(c, 409, "people_full");
      if (out === "adds") return fail(c, 429, "people_adds");
      return c.json({ ok: true, id: out.id });
    })
  );

  app.put(
    "/ziwei/people/:id",
    mutation(editPersonSchema, async (c, { user, body }) => {
      const shut = await closed(c, true);
      if (shut) return shut;
      const id = c.req.param("id") ?? "";
      if (!UUID.test(id)) return fail(c, 404, "not_found");
      if (profileProblems(body, today(c)).length) return fail(c, 400, "invalid_chart");
      const out = await editPerson(c.get("db")(), c.get("env").ziweiKey!, user.uid, id, { ...body, chart: body.chart as ZiweiChart }, new Date(c.get("now")()));
      if (out === "not_found") return fail(c, 404, "not_found");
      if (out === "locked") return fail(c, 409, "person_locked");
      return c.json({ ok: true });
    })
  );

  app.delete(
    "/ziwei/people/:id",
    mutation(z.object({}), async (c, { user }) => {
      const shut = await closed(c, false);
      if (shut) return shut;
      const id = c.req.param("id") ?? "";
      if (!UUID.test(id) || !(await deletePerson(c.get("db")(), user.uid, id))) return fail(c, 404, "not_found");
      return c.json({ ok: true });
    })
  );
}
