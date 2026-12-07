import { startSeason } from "@astro/app-core/draw/service";
import { askOptions, startCheckout } from "@astro/app-core/paid/checkout";
import { canStartSeason, seasonDraw } from "@astro/app-core/seasons";
import { and, eq, schema } from "@astro/db";
import { z } from "zod";
import { who, type App } from "../context";
import { fail, failure, mutation } from "../mutate";
import { countryOf, nudge, stripeOf } from "./ask";

/** Seasonal spreads (Plan 5 Part 4b): free once per season for accounts; picking uses /draw/pick. */
export function seasonRoutes(app: App) {
  app.post(
    "/season/start",
    mutation(z.object({ key: z.string().max(24) }), async (c, { user, body }) => {
      const db = c.get("db")();
      const now = new Date(c.get("now")());
      // Open today in the person's own time zone, switched on, and not deleted: checked on every start.
      if (!(await canStartSeason(db, user.uid, user.tz, body.key, now))) return fail(c, 409, "season_closed");
      return c.json(await startSeason(db, { userId: user.uid, timeZone: user.tz }, body.key, now));
    })
  );

  app.get("/season/:id", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const db = c.get("db")();
      const view = await seasonDraw(db, w.uid, c.req.param("id"));
      if (!view) return fail(c, 404, "not_found");
      // An AI reading of a drawn spread: the own-deck daily limit, at the Three pairs price.
      const options = await askOptions(db, w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, c.get("env")), "own");
      return c.json({ ...view, options });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/season/:id/checkout",
    mutation(z.object({ question: z.string().trim().max(280).default("") }), async (c, { user, body }) => {
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const id = c.req.param("id") ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(c, 404, "not_found");
      const db = c.get("db")();
      const s = schema.drawSession;
      const [draw] = await db.select({ id: s.id }).from(s).where(and(eq(s.id, id), eq(s.userId, user.uid), eq(s.kind, "season"), eq(s.status, "complete")));
      if (!draw) return fail(c, 404, "not_found");
      const env = c.get("env");
      const out = await startCheckout(
        { db, stripeFor: stripeOf(c, env), appUrl: env.APP_URL, now: new Date(c.get("now")()) },
        { userId: user.uid, email: user.email, question: body.question, spread: "three", country: countryOf(c), tz: user.tz, locale: user.locale, kind: "ai", ownDrawId: id, backTo: `/season/${id}` }
      );
      if (!("url" in out)) return fail(c, 422, out.refused);
      await nudge(c, env);
      return c.json(out);
    })
  );
}
