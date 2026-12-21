import { and, asc, eq, inArray, schema } from "@astro/db";
import { exportPage } from "@astro/app-core/export";
import { addCount } from "@astro/app-core/trust";
import { listDays, listRecords, openProfile as openNumbers, readMarks, readProfileRow as readNumbersRow } from "@astro/app-core/numbers";
import { localDay } from "@astro/draw";
import { openProfile, readProfileRow } from "@astro/app-core/ziwei";
import { listPeople } from "@astro/app-core/ziwei-people";
import { entriesForExport } from "@astro/app-core/ziwei-journal";
import { z } from "zod";
import { who, type App } from "../context";
import { fail, failure, mutation } from "../mutate";

const query = z.object({ part: z.enum(["account", "readings", "paid", "ziwei", "ziwei_journal", "ziwei_people", "numbers", "passes"]), cursor: z.string().max(200).optional(), private: z.literal("1").optional() });

/** "Download my data" (Plan 5 Part 2): the app fetches pages and builds the file itself; nothing is stored here. */
export function exportRoutes(app: App) {
  app.get("/export", async (c) => {
    // Read by the app's own fetch: another site starting it is told apart by Sec-Fetch-Site (browsers that send none pass).
    const site = c.req.header("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return fail(c, 403, "forbidden");
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const q = query.safeParse(c.req.query());
      if (!q.success) return fail(c, 400, "invalid_input");
      if (q.data.part === "ziwei_journal") {
        c.header("cache-control", "no-store");
        return c.json({ rows: await entriesForExport(c.get("db")(), w.uid), next: null });
      }
      if (q.data.part === "ziwei_people") {
        // Charts kept for other people (Part 6): name, relationship, birth details and chart, in plain JSON.
        const key = c.get("env").ziweiKey;
        const people = key ? await listPeople(c.get("db")(), key, w.uid, new Date(c.get("now")())) : [];
        c.header("cache-control", "no-store");
        return c.json({ rows: people.map((p) => ({ name: p.label, relation: p.relation, birth: p.birth, chart: p.chart, added: p.createdAt.slice(0, 10) })), next: null });
      }
      if (q.data.part === "ziwei") {
        // Zi Wei birth details and chart, in plain JSON: one row, or none.
        const row = await readProfileRow(c.get("db")(), w.uid);
        const key = c.get("env").ziweiKey;
        const profile = row?.sealed && key ? await openProfile(key, w.uid, row.sealed) : null;
        c.header("cache-control", "no-store");
        return c.json({ rows: profile ? [{ ...profile, firstSaved: row!.savedAt.toISOString().slice(0, 10), lastChanged: row!.changedAt.toISOString().slice(0, 10) }] : [], next: null });
      }
      if (q.data.part === "numbers") {
        // Numbers details in plain JSON (one row, or none), with the days kept from a Daily pass (up to 90) and the marks.
        const db = c.get("db")();
        const row = await readNumbersRow(db, w.uid);
        const key = c.get("env").numbersKey;
        const profile = row?.sealed && key ? await openNumbers(key, w.uid, row.sealed) : null;
        const days = profile ? await listDays(db, key!, w.uid, localDay(new Date(c.get("now")()), w.tz)) : [];
        // "Feels right" / "Not for me" marks, with the digits each one counted for.
        const marks = profile ? (await readMarks(db, key!, w.uid)).map(([date, format, rank, vote, mask]) => ({ date, list: format === "four" ? "4-digit" : "6 + extra", rank, mark: vote > 0 ? "feels right" : "not for me", digits: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => mask & (1 << d)) })) : [];
        // The daily records (up to 2 years): that day's pattern numbers, which reached the top 5, and the marks on them.
        const records = profile ? await listRecords(db, key!, w.uid) : [];
        c.header("cache-control", "no-store");
        return c.json({ rows: profile ? [{ ...profile, firstSaved: row!.savedAt.toISOString().slice(0, 10), lastChanged: row!.changedAt.toISOString().slice(0, 10), days, marks, records }] : [], next: null });
      }
      if (q.data.part === "passes") {
        // Daily passes that were paid (Stripe ids and unpaid checkouts left out).
        const d = schema.dailyPass;
        const rows = await c.get("db")()
          .select({ days: d.days, status: d.status, startsOn: d.startsOn, endsOn: d.endsOn, currency: d.currency, amountMinor: d.amountMinor, paidAt: d.paidAt, refundedAt: d.refundedAt })
          .from(d)
          .where(and(eq(d.userId, w.uid), inArray(d.status, ["paid", "refunding", "refunded"])))
          .orderBy(asc(d.paidAt));
        c.header("cache-control", "no-store");
        return c.json({ rows, next: null });
      }
      const page = await exportPage(c.get("db")(), w.uid, q.data.part, q.data.cursor ?? null, q.data.private === "1");
      c.header("cache-control", "no-store");
      return c.json(page);
    } catch (e) {
      return failure(c, e);
    }
  });

  /** The app tells us once a download finished, for the day total (no person recorded). */
  app.post(
    "/export/done",
    mutation(z.object({}), async (c) => {
      await addCount(c.get("db")(), "data_download", new Date(c.get("now")()));
      return c.json({ ok: true });
    })
  );
}
