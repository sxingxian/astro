import { askOptions, startCheckout } from "@astro/app-core/paid/checkout";
import type { StripeConfig } from "@astro/server";
import { z } from "zod";
import { who, type App, type C } from "../context";
import type { Env } from "../env";
import { fail, mutation } from "../mutate";

/** Cloudflare's country for the request (set at the edge; a browser can't choose it). */
export const countryOf = (c: C): string | null => ((c.req.raw as { cf?: { country?: string } }).cf?.country ?? c.req.header("cf-ipcountry") ?? null) || null;

/** The Stripe settings for this Worker's calls, if paid readings are set up. */
export const stripeOf = (c: C, env: Env): StripeConfig | null => (env.paid ? { key: env.paid.stripeKey, apiUrl: env.paid.stripeApiUrl, fetch: c.get("fetch") } : null);

const askBody = z.object({ question: z.string().trim().min(1).max(280), spread: z.enum(["one", "three"]) });

/** Paid questions: the Ask screen's options, and starting a checkout. */
export function askRoutes(app: App) {
  app.get("/ask/options", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const env = c.get("env");
    return c.json(await askOptions(c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), Boolean(env.paid)));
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
