import { clearProfile, nextChangeAt, openProfile, profileProblems, readProfileRow, saveSchema, sealProfile, writeProfile } from "@astro/app-core/ziwei";
import { getSetting } from "@astro/server";
import type { ZiweiChart } from "@astro/ziwei";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { fail, failure, mutation } from "../mutate";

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
      const profile = await openProfile(c.get("env").ziweiKey!, w.uid, row.sealed);
      return c.json({ profile, savedAt: row.savedAt.toISOString(), nextChangeAt: next?.toISOString() ?? null });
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

  app.delete(
    "/ziwei/me",
    mutation(z.object({}), async (c, { user }) => {
      const shut = await closed(c, false);
      if (shut) return shut;
      await clearProfile(c.get("db")(), user.uid);
      return c.json({ ok: true });
    })
  );
}
