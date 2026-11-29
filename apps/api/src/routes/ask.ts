import { askOptions, confirmFromStripe, getPaidReading, startCheckout } from "@astro/app-core/paid/checkout";
import type { Send } from "@astro/app-core/paid/types";
import type { StripeConfig } from "@astro/server";
import { z } from "zod";
import { who, type App, type C } from "../context";
import type { Env } from "../env";
import { fail, mutation } from "../mutate";

/** Cloudflare's country for the request (set at the edge; a browser can't choose it). */
export const countryOf = (c: C): string | null => ((c.req.raw as { cf?: { country?: string } }).cf?.country ?? c.req.header("cf-ipcountry") ?? null) || null;

/** The Stripe settings for this Worker's calls, if paid readings are set up. */
export const stripeOf = (c: C, env: Env): StripeConfig | null => (env.paid ? { key: env.paid.stripeKey, apiUrl: env.paid.stripeApiUrl, fetch: c.get("fetch") } : null);

/** Sends queue messages for paid readings (a no-op without the queue: nothing can be paid then). */
export const sendOf = (env: Env): Send => async (m) => {
  if (env.paid) await env.paid.readings.send(m);
};

const askBody = z.object({ question: z.string().trim().min(1).max(280), spread: z.enum(["one", "three"]) });

/** Paid questions: the Ask screen's options, and starting a checkout. */
export function askRoutes(app: App) {
  app.get("/ask/options", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const env = c.get("env");
    return c.json(await askOptions(c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), Boolean(env.paid)));
  });

  app.get("/ask/:id", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const db = c.get("db")();
    const env = c.get("env");
    const id = c.req.param("id");
    let view = await getPaidReading(db, w.uid, id);
    if (!view) return fail(c, 404, "not_found");
    const stripe = stripeOf(c, env);
    if (view.status === "awaiting_payment" && stripe) {
      await confirmFromStripe({ db, stripe, send: sendOf(env), now: new Date(c.get("now")()) }, id);
      view = (await getPaidReading(db, w.uid, id)) ?? view;
    }
    return c.json(view);
  });

  app.post(
    "/ask",
    mutation(askBody, async (c, { user, body }) => {
      if (!user.emailVerified) return fail(c, 403, "email_not_verified");
      const env = c.get("env");
      const out = await startCheckout(
        { db: c.get("db")(), stripe: stripeOf(c, env), appUrl: env.APP_URL, now: new Date(c.get("now")()) },
        { userId: user.uid, email: user.email, question: body.question, spread: body.spread, country: countryOf(c), tz: user.tz }
      );
      return "url" in out ? c.json(out) : fail(c, 422, out.refused);
    })
  );
}
