import { and, eq, schema, sql, type Db } from "@astro/db";
import { archivePrice, can, createPrice, createProduct, HttpError, priceChangedEmail, StripeError, type AuditEntry, type EmailT, type Mail, type Role, type StripeConfig } from "@astro/server";
import { ownerEmail } from "./ai";
import { money } from "./money";

export { money };

type Product = (typeof schema.PRODUCTS)[number];
type Currency = (typeof schema.CURRENCIES)[number];
type Spread = "one" | "three";

/** Stripe's own limits for one charge; Astro adds none (owner's ruling, 29 Nov). */
export const STRIPE_MIN = 50;
export const STRIPE_MAX = 99_999_999;
export const RANGE_MESSAGE = "Each price must be between 0.50 and 999,999.99 (Stripe's limits).";

const PRODUCT_NAME: Record<Product, string> = { ai_reading: "Astro AI reading", reader_reading: "Astro reader reading" };
const SPREAD_NAME: Record<Spread, string> = { one: "One card", three: "Three pairs" };

export interface PriceRow {
  product: Product;
  spread: Spread;
  currency: Currency;
  /** Null until the owner first sets it. Selling also needs `stripePriceId`. */
  amountMinor: number | null;
  /** The amount being synced, or the one Stripe refused. */
  pendingMinor: number | null;
  stripePriceId: string | null;
  syncError: string | null;
  updatedAt: Date | null;
}

export interface PriceChange {
  product: Product;
  spread: Spread;
  currency: Currency;
  amountMinor: number;
}

export interface PricingDeps {
  /** Null when STRIPE_PRICES_KEY isn't set. */
  stripe: StripeConfig | null;
  sendMail: (m: Mail) => Promise<void>;
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
  emailT?: EmailT;
}

type Staff = { id: string; role: Role; email: string };

/** Every product, spread and currency, in a fixed order, with unset ones as empty rows. */
export async function listPrices(db: Db): Promise<PriceRow[]> {
  const rows = await db.select().from(schema.price);
  return schema.PRODUCTS.flatMap((product) =>
    (["one", "three"] as const).flatMap((spread) =>
      schema.CURRENCIES.map((currency) => {
        const r = rows.find((x) => x.product === product && x.spread === spread && x.currency === currency);
        const set = !!r?.stripePriceId;
        return { product, spread, currency, amountMinor: set ? r.amountMinor : null, pendingMinor: r?.pendingMinor ?? (r && !set ? r.amountMinor : null), stripePriceId: r?.stripePriceId ?? null, syncError: r?.syncError ?? null, updatedAt: r?.updatedAt ?? null };
      })
    )
  );
}

const where = (c: PriceChange) => and(eq(schema.price.product, c.product), eq(schema.price.spread, c.spread), eq(schema.price.currency, c.currency));

/**
 * Changes prices, owner only (the route checks the authenticator code). For each change: note the pending amount,
 * make the Stripe Price, then switch to it in one update and archive the old one. If Stripe refuses, the old price
 * keeps selling and the row shows Not synced. No database transaction is held across a Stripe call.
 */
export async function savePrices(db: Db, deps: PricingDeps, staff: Staff, changes: PriceChange[], now: Date): Promise<{ saved: number; failed: number }> {
  if (!can(staff.role, "pricing.edit")) throw new HttpError(403, "forbidden");
  if (changes.some((c) => !Number.isInteger(c.amountMinor) || c.amountMinor < STRIPE_MIN || c.amountMinor > STRIPE_MAX)) throw new HttpError(400, "amount_range");
  const cfg = deps.stripe;
  if (!cfg) throw new HttpError(409, "stripe_not_connected");
  let saved = 0;
  let failed = 0;
  for (const c of changes) {
    const [old] = await db.select().from(schema.price).where(where(c));
    if (old?.stripePriceId && old.amountMinor === c.amountMinor && !old.syncError) continue;
    // A new row starts unsellable (no Stripe price yet), so recording it before Stripe answers is safe.
    await db
      .insert(schema.price)
      .values({ ...c, pendingMinor: c.amountMinor, updatedBy: staff.id, updatedAt: now })
      .onConflictDoUpdate({ target: [schema.price.product, schema.price.spread, schema.price.currency], set: { pendingMinor: c.amountMinor, updatedBy: staff.id, updatedAt: now } });
    try {
      const productId = await ensureProduct(db, cfg, c.product, c.spread);
      // The old price id is in the key, so returning to an earlier amount makes a fresh Price; a retry reuses it.
      const created = await createPrice(cfg, { product: productId, currency: c.currency, unitAmount: c.amountMinor }, `price-${c.product}-${c.spread}-${c.currency}-${c.amountMinor}-${old?.stripePriceId ?? "new"}`);
      await db.update(schema.price).set({ amountMinor: c.amountMinor, stripePriceId: created.id, pendingMinor: null, syncError: null, updatedBy: staff.id, updatedAt: now }).where(where(c));
      if (old?.stripePriceId) {
        await archivePrice(cfg, old.stripePriceId).catch((e: unknown) => console.warn("price archive failed", old.stripePriceId, e instanceof Error ? e.message : e));
      }
    } catch (e) {
      if (!(e instanceof StripeError)) throw e;
      failed++;
      await db.update(schema.price).set({ syncError: `Stripe ${e.status}${e.code ? ` ${e.code}` : ""}`.slice(0, 200), updatedAt: now }).where(where(c));
      continue;
    }
    saved++;
    const from = old?.stripePriceId ? old.amountMinor : null;
    await deps.audit({ action: "pricing.change", entity: "price", entityId: `${c.product}/${c.spread}/${c.currency}`, summary: { product: c.product, spread: c.spread, currency: c.currency, from: from ?? 0, to: c.amountMinor } });
    const to = await ownerEmail(db);
    if (to) await deps.sendMail(priceChangedEmail(to, { what: `${PRODUCT_NAME[c.product]}, ${SPREAD_NAME[c.spread]}`, from: from === null ? "not set" : money(c.currency, from), to: money(c.currency, c.amountMinor), by: staff.email, at: now }, deps.emailT));
  }
  return { saved, failed };
}

/** The Stripe Product for a product and spread ("Astro AI reading · One card"), made once, shared by both currencies. */
async function ensureProduct(db: Db, cfg: StripeConfig, product: Product, spread: Spread): Promise<string> {
  const same = and(eq(schema.price.product, product), eq(schema.price.spread, spread));
  const [hit] = await db.select({ id: schema.price.stripeProductId }).from(schema.price).where(and(same, sql`${schema.price.stripeProductId} is not null`)).limit(1);
  if (hit?.id) return hit.id;
  const made = await createProduct(cfg, `${PRODUCT_NAME[product]} · ${SPREAD_NAME[spread]}`, `product-${product}-${spread}`);
  await db.update(schema.price).set({ stripeProductId: made.id }).where(same);
  return made.id;
}
