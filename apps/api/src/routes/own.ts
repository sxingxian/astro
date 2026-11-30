import { NOTE_MAX } from "@astro/app-core/journal";
import { deleteOwnDraw, logOwnDraw, ownDraw } from "@astro/app-core/own";
import { z } from "zod";
import { who, type App } from "../context";
import { fail, failure, mutation } from "../mutate";

const logBody = z.object({
  spread: z.enum(["one", "three"]),
  positions: z.array(z.object({ card: z.string().max(40), reversed: z.boolean() })).min(1).max(12), // the exact count is checked with the cards, as bad_cards
  question: z.string().max(400).optional(),
  note: z.string().max(NOTE_MAX + 200).optional()
});

/** Draws people log from their own physical deck (Plan 5 Part 1). */
export function ownRoutes(app: App) {
  app.post(
    "/own",
    mutation(logBody, async (c, { user, body }) => {
      try {
        return c.json(await logOwnDraw(c.get("db")(), user.uid, user.tz, { spread: body.spread, cards: { positions: body.positions }, question: body.question, note: body.note }, new Date(c.get("now")())));
      } catch (e) {
        return failure(c, e);
      }
    })
  );

  app.get("/own/:id", async (c) => {
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const view = await ownDraw(c.get("db")(), w.uid, c.req.param("id"));
      return view ? c.json(view) : fail(c, 404, "not_found");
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
}
