import { clearProfile, nextChangeAt, openProfile, readProfileRow, saveSchema, sealProfile, toProfile, writeProfile } from "@astro/app-core/numbers";
import { localDay } from "@astro/draw";
import { personalFreeNumbers } from "@astro/numbers";
import { getSetting } from "@astro/server";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { fail, failure, mutation } from "../mutate";

/** Saving and reading need the switch on and both keys set; turning off works whenever the data key is set. */
async function closed(c: C, needSwitch: boolean): Promise<Response | null> {
  const env = c.get("env");
  if (!env.numbersKey || (needSwitch && !env.numbersSeed)) return fail(c, 503, "numbers_unavailable");
  if (needSwitch && !(await getSetting(c.get("db")(), "numbers_enabled"))) return fail(c, 404, "not_found");
  return null;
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
      const profile = await openProfile(c.get("env").numbersKey!, w.uid, row.sealed);
      return c.json({ profile, savedAt: row.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null });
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
      const row = await readProfileRow(c.get("db")(), w.uid);
      c.header("cache-control", "no-store");
      if (!row?.sealed) return fail(c, 404, "no_profile");
      const env = c.get("env");
      const profile = await openProfile(env.numbersKey!, w.uid, row.sealed);
      const today = localDay(new Date(c.get("now")()), w.tz);
      // A birth date later than the person's today can only follow a time-zone change; show nothing rather than fail.
      if (profile.birth > today) return fail(c, 404, "no_profile");
      // Only the number of the day: the lists (and the seed key) are for the Daily pass, in Part B.
      return c.json(personalFreeNumbers({ profile, today }));
    } catch (e) {
      return failure(c, e);
    }
  });
}
