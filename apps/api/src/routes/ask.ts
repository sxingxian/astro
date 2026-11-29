import { pick } from "@astro/app-core/draw/service";
import { askOptions, confirmFromStripe, getPaidReading, paidDraw, reportProblem, startCheckout, startWriting } from "@astro/app-core/paid/checkout";
import { nudgeSweep } from "@astro/app-core/paid/sweep";
import type { Send, StripeFor } from "@astro/app-core/paid/types";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { stripeForEnv, type Env } from "../env";
import { fail, failure, mutation } from "../mutate";

/** Cloudflare's country for the request (set at the edge; a browser can't choose it). */
export const countryOf = (c: C): string | null => ((c.req.raw as { cf?: { country?: string } }).cf?.country ?? c.req.header("cf-ipcountry") ?? null) || null;

/** The Stripe settings for this Worker's calls, if paid readings are set up. */
export const stripeOf = (c: C, env: Env): StripeFor | null => (env.paid ? stripeForEnv(env.paid, c.get("fetch")) : null);

/** Sends queue messages for paid readings (a no-op without the queue: nothing can be paid then). */
/** Restarts the sweep if its queue chain has stopped (there's no cron trigger). Paid activity only; a failure is logged, never shown. */
export async function nudge(c: C, env: Env): Promise<void> {
  const readings = env.paid?.readings;
  if (!readings) return;
  await nudgeSweep(c.get("db")(), async (delaySeconds) => void (await readings.send({ kind: "sweep" }, { delaySeconds })), new Date(c.get("now")())).catch((e: unknown) =>
    console.error("astro-api: sweep nudge failed", e instanceof Error ? e.name : "error")
  );
}

export const sendOf = (env: Env): Send => async (m) => {
  if (env.paid) await env.paid.readings.send(m);
};

const pickBody = z.object({ stage: z.enum(["single", "majors", "minors"]), positions: z.array(z.number().int().min(0).max(77)).min(1).max(3) });

const problemBody = z.object({ kind: z.enum(["not_my_question", "wrong_cards", "upsetting", "other"]), note: z.string().max(500).optional() });

const askBody = z.object({ question: z.string().trim().min(1).max(280), spread: z.enum(["one", "three"]) });

/** Paid questions: the Ask screen's options, and starting a checkout. */
export function askRoutes(app: App) {
  app.get("/ask/options", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const env = c.get("env");
    return c.json(await askOptions(c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, env)));
  });

  app.get("/ask/:id", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const db = c.get("db")();
    const env = c.get("env");
    const id = c.req.param("id");
    let view = await getPaidReading(db, w.uid, id);
    if (!view) return fail(c, 404, "not_found");
    const stripeFor = stripeOf(c, env);
    if (view.status === "awaiting_payment" && stripeFor) {
      await confirmFromStripe({ db, stripeFor, send: sendOf(env), now: new Date(c.get("now")()) }, id);
      view = (await getPaidReading(db, w.uid, id)) ?? view;
    }
    if (view.status !== "ready" && view.status !== "refunded" && view.status !== "expired") await nudge(c, env);
    return c.json(view);
  });

  // Picking a paid reading's cards: the daily draw's pick, on the paid reading's own sealed decks.
  app.post(
    "/ask/:id/pick",
    mutation(pickBody, async (c, { user, body }) => {
      const db = c.get("db")();
      const id = c.req.param("id") ?? "";
      const r = await paidDraw(db, user.uid, id);
      if (!r) return fail(c, 404, "not_found");
      if (!r.drawSessionId || r.status === "awaiting_payment" || r.status === "expired") return fail(c, 409, "not_picking");
      const now = new Date(c.get("now")());
      try {
        const out = await pick(db, { kind: "user", userId: user.uid, timeZone: r.timeZone }, r.drawSessionId, body.stage, body.positions, now);
        if (out.status === "complete") await startWriting(db, sendOf(c.get("env")), id, now);
        return c.json(out);
      } catch (e) {
        return failure(c, e);
      }
    })
  );

  // "Report a problem" on a ready reading: once, for the owner or admin to look at in Orders and refunds.
  app.post(
    "/ask/:id/problem",
    mutation(problemBody, async (c, { user, body }) => {
      const out = await reportProblem(c.get("db")(), user.uid, c.req.param("id") ?? "", body, new Date(c.get("now")()));
      return out === "ok" ? c.json({ ok: true }) : fail(c, out === "missing" ? 404 : 409, out === "missing" ? "not_found" : "closed");
    })
  );

  app.post(
    "/ask",
    mutation(askBody, async (c, { user, body }) => {
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const env = c.get("env");
      const out = await startCheckout(
        { db: c.get("db")(), stripeFor: stripeOf(c, env), appUrl: env.APP_URL, now: new Date(c.get("now")()) },
        { userId: user.uid, email: user.email, question: body.question, spread: body.spread, country: countryOf(c), tz: user.tz }
      );
      if (!("url" in out)) return fail(c, 422, out.refused);
      await nudge(c, env);
      return c.json(out);
    })
  );
}
