import { pick } from "@astro/app-core/draw/service";
import { createMailer } from "@astro/app-core/mail";
import { askOptions, askReadMode, cancelWaiting, cardsPicked, confirmFromStripe, getPaidReading, isStaff, paidDraw, reportProblem, startCheckout } from "@astro/app-core/paid/checkout";
import { confirmChallenge, requestChallenge } from "@astro/app-core/paid/challenge";
import { askFollowUp } from "@astro/app-core/paid/reader/reply";
import { askGuidance, pickPaidGuidance, themeFirst } from "@astro/app-core/paid/guidance";
import { GUIDANCE_SEALS } from "@astro/cards";
import { deleteReview, postReview, readerReviews } from "@astro/app-core/reviews";
import { readerOptions } from "@astro/app-core/paid/reader/checkout";
import type { Notify } from "@astro/app-core/paid/reader/desk";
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

/** Sends email from a request (reader offers and the like). A failed send is logged, never shown to the person. */
export const notifyOf = (c: C, env: Env): Notify => {
  const mailer = createMailer({ driver: env.MAIL_DRIVER, from: env.EMAIL_FROM, apiKey: env.RESEND_API_KEY, db: c.get("db")() });
  return { mail: async (m) => void (await mailer.send(m).catch(() => console.error("astro-api: email not sent"))), appUrl: env.APP_URL };
};

export const sendOf = (env: Env): Send => async (m, opts) => {
  if (env.paid) await env.paid.readings.send(m, opts);
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pickBody = z.object({ stage: z.enum(["single", "majors", "minors", "oracle"]), positions: z.array(z.number().int().min(0).max(79)).min(1).max(10), /** One card at a time: the places picked so far. */ partial: z.boolean().optional() }); // 10: the Celtic Cross

const problemBody = z.object({ kind: z.enum(["not_my_question", "wrong_cards", "upsetting", "other"]), note: z.string().max(500).optional() });

const askBody = z.object({
  question: z.string().trim().min(1).max(280),
  spread: z.enum(["one", "three", "celtic"]),
  kind: z.enum(["ai", "reader"]).default("ai"),
  readerId: z.string().min(1).max(64).nullish(),
  pickedBy: z.enum(["person", "reader"]).default("person"),
  // A guidance card: AI readings give the role; a chosen oracle reader's reading gives null (the reader sets it).
  guidance: z.object({ role: z.enum(GUIDANCE_SEALS).nullable() }).nullish(),
  // Tarot, or Astro Oracle cards alone (spec 2026-12-20 §7).
  service: z.enum(["tarot", "oracle"]).default("tarot")
});

/** Paid questions: the Ask screen's options, and starting a checkout. */
export function askRoutes(app: App) {
  app.get("/ask/options", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const env = c.get("env");
    const args = [c.get("db")(), w.uid, countryOf(c), w.tz, new Date(c.get("now")()), stripeOf(c, env)] as const;
    const [options, guidance, read] = await Promise.all([c.req.query("kind") === "reader" ? readerOptions(...args, isStaff) : askOptions(...args), askGuidance(args[0], w.uid), askReadMode(args[0], w.uid)]);
    return c.json({ ...options, guidance, read });
  });

  app.get("/ask/:id", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const db = c.get("db")();
    const env = c.get("env");
    const id = c.req.param("id");
    const now = new Date(c.get("now")());
    let view = await getPaidReading(db, w.uid, id, now);
    if (!view) return fail(c, 404, "not_found");
    const stripeFor = stripeOf(c, env);
    if (view.status === "awaiting_payment" && stripeFor) {
      await confirmFromStripe({ db, stripeFor, send: sendOf(env), notify: notifyOf(c, env), now: new Date(c.get("now")()) }, id);
      view = (await getPaidReading(db, w.uid, id, now)) ?? view;
    }
    if (view.challenge?.status === "awaiting_payment" && stripeFor) {
      await confirmChallenge({ db, stripeFor, send: sendOf(env), now }, id);
      view = (await getPaidReading(db, w.uid, id, now)) ?? view;
    }
    if ((view.status !== "ready" && view.status !== "refunded" && view.status !== "expired") || view.challenge?.status === "writing") await nudge(c, env);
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
      // A Theme guidance card is drawn before the tarot.
      if (await themeFirst(db, id)) return fail(c, 409, "wrong_stage");
      const now = new Date(c.get("now")());
      try {
        const out = await pick(db, { kind: "user", userId: user.uid, timeZone: r.timeZone }, r.drawSessionId, body.stage, body.positions, now, body.partial);
        if (out.status === "complete") await cardsPicked(db, sendOf(c.get("env")), notifyOf(c, c.get("env")), id, now);
        return c.json(out);
      } catch (e) {
        return failure(c, e);
      }
    })
  );

  // The paid reading's guidance card: drawn by its owner only, once, while it's waiting for it.
  app.post(
    "/ask/:id/guidance",
    mutation(z.object({ position: z.number().int().min(0).max(51) }), async (c, { user, body }) => {
      const db = c.get("db")();
      const id = c.req.param("id") ?? "";
      if (!UUID.test(id)) return fail(c, 404, "not_found");
      const now = new Date(c.get("now")());
      const out = await pickPaidGuidance(db, user.uid, id, body.position, now);
      if (out.ready) await cardsPicked(db, sendOf(c.get("env")), notifyOf(c, c.get("env")), id, now);
      await nudge(c, c.get("env"));
      return c.json({ card: out.card });
    })
  );

  // A reader reading no reader has taken yet: cancel for a full refund.
  app.post(
    "/ask/:id/cancel",
    mutation(z.object({}), async (c, { user }) => {
      const env = c.get("env");
      await cancelWaiting(c.get("db")(), sendOf(env), user.uid, c.req.param("id") ?? "", new Date(c.get("now")()));
      await nudge(c, env);
      return c.json({ ok: true });
    })
  );

  // The one follow-up question on a delivered reader reading.
  app.post(
    "/ask/:id/follow-up",
    mutation(z.object({ question: z.string().trim().min(1).max(500) }), async (c, { user, body }) => {
      const env = c.get("env");
      await askFollowUp(c.get("db")(), notifyOf(c, env), user.uid, c.req.param("id") ?? "", body.question, new Date(c.get("now")()));
      await nudge(c, env);
      return c.json({ ok: true });
    })
  );

  // "Challenge this reading": once per ready AI reading; free, paid or off as the portal sets it.
  app.post(
    "/ask/:id/challenge",
    mutation(z.object({}), async (c, { user }) => {
      const env = c.get("env");
      const out = await requestChallenge({ db: c.get("db")(), send: sendOf(env), now: new Date(c.get("now")()), stripeFor: stripeOf(c, env), appUrl: env.APP_URL }, user.uid, c.req.param("id") ?? "");
      switch (out.outcome) {
        case "checkout":
          return c.json({ url: out.url });
        case "writing":
          await nudge(c, env);
          return c.json({ status: "writing" });
        case "wait":
          return c.json({ error: "wait", retryAt: out.retryAt.toISOString() }, 429);
        case "missing":
          return fail(c, 404, "not_found");
        case "exists":
          return fail(c, 409, "exists");
        case "off":
          return fail(c, 403, "off");
        case "paused":
          return fail(c, 503, "paused");
      }
    })
  );

  // A review of the real reader who read a delivered reading: once, within 30 days (Plan 5 Part 3).
  app.post(
    "/ask/:id/review",
    mutation(z.object({ stars: z.number().int().min(1).max(5), comment: z.string().max(280).optional() }), async (c, { user, body }) => {
      const out = await postReview(c.get("db")(), user.uid, c.req.param("id") ?? "", body, new Date(c.get("now")()));
      if (out === "ok") return c.json({ ok: true });
      if (out === "missing") return fail(c, 404, "not_found");
      if (out === "exists" || out === "late") return fail(c, 409, out);
      return fail(c, 422, out);
    })
  );
  app.post(
    "/ask/:id/review/delete",
    mutation(z.object({}), async (c, { user }) => {
      await deleteReview(c.get("db")(), user.uid, c.req.param("id") ?? "");
      return c.json({ ok: true });
    })
  );
  app.get("/readers/:id/reviews", async (c) => {
    if (!(await who(c))) return fail(c, 401, "signed_out");
    const out = await readerReviews(c.get("db")(), c.req.param("id"));
    return out ? c.json(out) : fail(c, 404, "not_found");
  });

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
        { userId: user.uid, email: user.email, question: body.question, spread: body.spread, country: countryOf(c), tz: user.tz, locale: user.locale, kind: body.kind, readerId: body.readerId ?? null, pickedBy: body.pickedBy, guidance: body.guidance ?? null, service: body.service }
      );
      if (!("url" in out)) return fail(c, 422, out.refused);
      await nudge(c, env);
      return c.json(out);
    })
  );
}
