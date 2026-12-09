import { markChallengeExpired, markChallengePaid, markChallengeRefunded } from "@astro/app-core/paid/challenge";
import { markExpired, markPaid, markRefunded } from "@astro/app-core/paid/checkout";
import { markPassExpired, markPassPaid, markPassRefunded } from "@astro/app-core/paid/pass";
import { eq, schema } from "@astro/db";
import type { StripeMode } from "@astro/db/schema";
import { retrievePaymentIntent, verifyWebhook, type StripeConfig } from "@astro/server";
import type { App } from "../context";
import { notifyOf, nudge, sendOf, stripeOf } from "./ask";

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);

/**
 * A held card (capture_method manual) leaves the checkout "unpaid" until it's charged, so Stripe itself is asked: the
 * payment counts only if its card is held for exactly the checkout's amount. Never trusted from the event alone.
 */
async function cardHeld(cfg: StripeConfig | null, pi: string | null, amount: unknown): Promise<boolean> {
  if (!cfg || !pi) return false;
  const p = await retrievePaymentIntent(cfg, pi).catch(() => null);
  return p?.status === "requires_capture" && p.amount === amount;
}

/**
 * Stripe's webhook. Only a correctly signed event within 5 minutes is read. Each change happens only from the state
 * it expects, and handled events are remembered, so Stripe's retries and late events never act twice.
 */
export function stripeRoutes(app: App) {
  app.post("/stripe/webhook", async (c) => {
    const env = c.get("env");
    if (!env.paid) return c.json({ error: "not_configured" }, 503);
    const now = new Date(c.get("now")());
    // Each mode signs with its own secret. The secret that verifies the event says its mode, and Stripe's own
    // livemode flag must agree, so a test event can never act on a live reading.
    const raw = await c.req.text();
    const header = c.req.header("stripe-signature") ?? null;
    const at = Math.floor(now.getTime() / 1000);
    let event: Awaited<ReturnType<typeof verifyWebhook>> = null;
    let mode: StripeMode = "test";
    for (const m of ["live", "test"] as const) {
      const keys = env.paid.stripe[m];
      if (!keys || event) continue;
      event = await verifyWebhook(raw, header, keys.webhookSecret, at);
      mode = m;
    }
    if (!event || (typeof event.livemode === "boolean" && event.livemode !== (mode === "live"))) return c.json({ error: "bad_signature" }, 400);
    const db = c.get("db")();
    if ((await db.select({ id: schema.stripeEvent.id }).from(schema.stripeEvent).where(eq(schema.stripeEvent.id, event.id))).length) return c.json({ ok: true, repeat: true });

    const o = event.data.object as Obj;
    // A challenge's checkout (Plan 5 Part 3) names its reading as challenge_for and never as reading_id.
    const challengeFor = str((o.metadata as Obj | undefined)?.challenge_for);
    // A Daily pass's checkout names only pass_id (Numbers Part B1).
    const passId = str((o.metadata as Obj | undefined)?.pass_id);
    const readingId = challengeFor || passId ? null : (str((o.metadata as Obj | undefined)?.reading_id) ?? str(o.client_reference_id));
    switch (event.type) {
      case "checkout.session.completed":
        if (passId && o.payment_status === "paid") await markPassPaid(db, stripeOf(c, env), passId, { id: String(o.id), amount_total: o.amount_total as number, currency: str(o.currency), payment_intent: str(o.payment_intent) }, now, mode);
        if (challengeFor && o.payment_status === "paid") await markChallengePaid(db, sendOf(env), challengeFor, { id: String(o.id), amount_total: o.amount_total as number, currency: str(o.currency), payment_intent: str(o.payment_intent) }, now, mode);
        if (readingId && (o.payment_status === "paid" || (o.status === "complete" && (await cardHeld(stripeOf(c, env)?.(mode) ?? null, str(o.payment_intent), o.amount_total))))) await markPaid(db, sendOf(env), readingId, { id: String(o.id), amount_total: o.amount_total as number, currency: str(o.currency), payment_intent: str(o.payment_intent) }, now, mode, notifyOf(c, env));
        break;
      case "checkout.session.expired":
        if (passId) await markPassExpired(db, passId, String(o.id));
        if (challengeFor) await markChallengeExpired(db, challengeFor, String(o.id), now);
        if (readingId) await markExpired(db, readingId, String(o.id), now);
        break;
      case "charge.refunded": {
        const pi = str(o.payment_intent);
        const refund = ((o.refunds as { data?: Obj[] } | undefined)?.data ?? [])[0];
        if (pi) await Promise.all([markRefunded(db, pi, str(refund?.id), now), markChallengeRefunded(db, pi, str(refund?.id), now)]);
        // A pass ends only on a full refund; a partial one (goodwill) leaves it running.
        if (pi && o.refunded === true) await markPassRefunded(db, pi, str(refund?.id), now);
        break;
      }
      case "refund.updated": {
        const pi = str(o.payment_intent);
        // A failed refund stays "refunding": the sweep tries again with the same idempotency key.
        if (pi && o.status === "succeeded") await Promise.all([markRefunded(db, pi, str(o.id), now), markChallengeRefunded(db, pi, str(o.id), now)]);
        break;
      }
      default:
        break;
    }
    await db.insert(schema.stripeEvent).values({ id: event.id, type: event.type, receivedAt: now }).onConflictDoNothing();
    await nudge(c, env);
    return c.json({ ok: true });
  });
}
