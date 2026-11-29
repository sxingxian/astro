import { schema } from "@astro/db";
import { z } from "zod";
import { getMailer } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { getEnv, pricesStripe } from "@/lib/env";
import { json, mutation, requireCan } from "@/lib/http";
import { setStripeMode } from "@/lib/pricing";
import { stepUp } from "@/lib/step-up";
import { emailT } from "@/lib/text";

export const dynamic = "force-dynamic";

/** Owner only, with a fresh code: switches paid readings between Stripe's test and live modes. */
export const POST = mutation(z.object({ mode: z.enum(schema.STRIPE_MODES), code: z.string().max(6) }), async ({ request, user, body }) => {
  requireCan(user, "pricing.edit");
  await stepUp(user, body.code);
  const db = getDb();
  await setStripeMode(db, { stripeFor: (m) => pricesStripe(getEnv(), m), sendMail: (m) => getMailer().send(m), audit: (e) => logAudit(user, request, e, db), emailT: await emailT(db) }, user, body.mode, new Date());
  return json({ mode: body.mode });
});
