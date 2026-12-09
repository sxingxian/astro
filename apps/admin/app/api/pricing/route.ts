import { schema } from "@astro/db";
import { z } from "zod";
import { getMailer } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { getEnv, pricesStripe } from "@/lib/env";
import { json, mutation, requireCan } from "@/lib/http";
import { listPrices, savePrices } from "@/lib/pricing";
import { stepUp } from "@/lib/step-up";
import { emailT } from "@/lib/text";

export const dynamic = "force-dynamic";

const change = z
  .object({ product: z.enum(schema.PRODUCTS), spread: z.enum(schema.PRICE_SPREADS), currency: z.enum(schema.CURRENCIES), mode: z.enum(schema.STRIPE_MODES), amountMinor: z.number().int() })
  .refine((c) => (schema.SPREADS_OF[c.product] as readonly string[]).includes(c.spread), { message: "spread" });

/** Owner only, with a fresh code: changes prices and syncs each to Stripe before it's used. */
export const POST = mutation(z.object({ changes: z.array(change).min(1).max(8), code: z.string().max(6) }), async ({ request, user, body }) => {
  requireCan(user, "pricing.edit");
  await stepUp(user, body.code);
  const db = getDb();
  const result = await savePrices(db, { stripeFor: (m) => pricesStripe(getEnv(), m), sendMail: (m) => getMailer().send(m), audit: (e) => logAudit(user, request, e, db), emailT: await emailT(db) }, user, body.changes, new Date());
  return json({ ...result, prices: await listPrices(db) });
});
