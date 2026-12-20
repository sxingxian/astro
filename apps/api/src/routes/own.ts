import { NOTE_MAX } from "@astro/app-core/journal";
import { GuidanceInput } from "@astro/app-core/guidance-input";
import { DECKS } from "@astro/cards";
import { deleteOwnDraw, logOwnDraw, logOwnOracle, ownDraw } from "@astro/app-core/own";
import { askOptions, startCheckout } from "@astro/app-core/paid/checkout";
import { and, eq, schema, sql } from "@astro/db";
import { z } from "zod";
import { who, type App } from "../context";
import { fail, failure, mutation } from "../mutate";
import { countryOf, nudge, stripeOf } from "./ask";

const logBody = z.object({
  spread: z.enum(["one", "three"]),
  deck: z.enum(DECKS).default("astro"),
  positions: z.array(z.object({ card: z.string().max(40), reversed: z.boolean() })).min(1).max(12), // the exact count is checked with the cards, as bad_cards
  question: z.string().max(400).optional(),
  note: z.string().max(NOTE_MAX + 200).optional(),
  guidance: GuidanceInput.optional()
});

// A draw from the person's own oracle deck (spec 2026-12-20 §8); exact limits are checked with the cards, as bad_cards.
const oracleLogBody = z.object({
  deckName: z.string().max(200).optional(),
  cards: z.array(z.object({ cardName: z.string().max(200), message: z.string().max(600).optional() })).min(1).max(3),
  question: z.string().max(400).optional(),
  note: z.string().max(NOTE_MAX + 200).optional()
});

/** Draws people log from their own physical deck (Plan 5 Part 1). */
export function ownRoutes(app: App) {
  app.post(
    "/own/oracle",
    mutation(oracleLogBody, async (c, { user, body }) => {
      try {
        return c.json(await logOwnOracle(c.get("db")(), user.uid, user.tz, body, new Date(c.get("now")())));
      } catch (e) {
        return failure(c, e);
      }
    })
  );

  app.post(
    "/own",
    mutation(logBody, async (c, { user, body }) => {
      try {
        return c.json(await logOwnDraw(c.get("db")(), user.uid, user.tz, { spread: body.spread, deck: body.deck, cards: { positions: body.positions }, question: body.question, note: body.note, guidance: body.guidance }, new Date(c.get("now")())));
      } catch (e) {
        return failure(c, e);
      }
    })
  );

  // The Log a draw form's "AI reading" choice: price and whether it can be bought now (before /own/:id).
  app.get("/own/options", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      return c.json(await askOptions(c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, c.get("env")), "own"));
    } catch (e) {
      return failure(c, e);
    }
  });

  app.get("/own/:id", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const db = c.get("db")();
      const view = await ownDraw(db, w.uid, c.req.param("id"));
      if (!view) return fail(c, 404, "not_found");
      // Price and whether an AI reading can be bought now, with own-deck readings' own daily limit.
      const options = await askOptions(db, w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, c.get("env")), "own");
      return c.json({ ...view, options });
    } catch (e) {
      return failure(c, e);
    }
  });

  app.post(
    "/own/:id/delete",
    mutation(z.object({}), async (c, { user }) => {
      const out = await deleteOwnDraw(c.get("db")(), user.uid, c.req.param("id") ?? "");
      return out === "deleted" ? c.json({ ok: true }) : out === "in_use" ? fail(c, 409, "in_use") : fail(c, 404, "not_found");
    })
  );

  // A paid AI reading of the draw: the cards are already drawn, so its spread is the draw's, never the request's.
  app.post(
    "/own/:id/checkout",
    mutation(z.object({ question: z.string().trim().max(280).default("") }), async (c, { user, body }) => {
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const id = c.req.param("id") ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(c, 404, "not_found");
      const db = c.get("db")();
      const s = schema.drawSession;
      const [draw] = await db
        .select({ spread: s.spread, cards: sql<number>`(select count(*)::int from own_oracle_card o where o.session_id = ${s.id})` })
        .from(s)
        .where(and(eq(s.id, id), eq(s.userId, user.uid), eq(s.kind, "own"), eq(s.status, "complete")));
      // An own oracle deck's log (spec 2026-12-20 §8) is an Oracle reading at the price for one card (1 card) or three (2–3).
      const oracle = draw?.spread === "oracle_own";
      const spread = oracle ? (draw.cards > 1 ? "three" : "one") : draw?.spread;
      if (!draw || (spread !== "one" && spread !== "three") || (oracle && draw.cards < 1)) return fail(c, 404, "not_found");
      const env = c.get("env");
      const out = await startCheckout(
        { db, stripeFor: stripeOf(c, env), appUrl: env.APP_URL, now: new Date(c.get("now")()) },
        { userId: user.uid, email: user.email, question: body.question, spread, country: countryOf(c), tz: user.tz, locale: user.locale, kind: "ai", ownDrawId: id, backTo: `/own/${id}`, service: oracle ? "oracle" : "tarot" }
      );
      if (!("url" in out)) return fail(c, 422, out.refused);
      await nudge(c, env);
      return c.json(out);
    })
  );
}
