import { and, eq, schema, sql, type Db } from "@astro/db";
import { archivePrice, can, createPrice, createProduct, HttpError, priceChangedEmail, setSetting, StripeError, type AuditEntry, type EmailT, type Mail, type Role, type StripeConfig } from "@astro/server";
import { ownerEmail } from "./ai";
import { money } from "./money";

export { money };

type Product = (typeof schema.PRODUCTS)[number];
type Currency = (typeof schema.CURRENCIES)[number];
type Spread = (typeof schema.PRICE_SPREADS)[number];
type Mode = (typeof schema.STRIPE_MODES)[number];

/** Stripe's own limits for one charge; Astro adds none (owner's ruling, 29 Nov). */
export const STRIPE_MIN = 50;
export const STRIPE_MAX = 99_999_999;
export const RANGE_MESSAGE = "Each price must be between 0.50 and 999,999.99 (Stripe's limits).";

const PRODUCT_NAME: Record<Product, string> = { ai_reading: "Astro AI reading", reader_reading: "Astro reader reading", challenge: "Astro challenge to a reading", daily_pass: "Astro Daily pass", ziwei_ai: "Astro Zi Wei reading", ziwei_reader: "Astro Zi Wei reader reading" };
const SPREAD_NAME: Record<Spread, string> = { one: "One card", three: "Three pairs", d14: "14 days", d30: "30 days", decade: "Decade", year: "This year", question: "A question", chart: "Whole chart", pair: "Together (two charts)", celtic: "Celtic Cross" };

export interface PriceRow {
  product: Product;
  spread: Spread;
  currency: Currency;
  mode: Mode;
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
  mode: Mode;
  amountMinor: number;
}

export interface PricingDeps {
  /** Stripe for one mode; null when that mode's prices key isn't set. */
  stripeFor: (mode: Mode) => StripeConfig | null;
  sendMail: (m: Mail) => Promise<void>;
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
  emailT?: EmailT;
}

type Staff = { id: string; role: Role; email: string };

/** Every mode, product, spread and currency, in a fixed order, with unset ones as empty rows. */
export async function listPrices(db: Db): Promise<PriceRow[]> {
  const rows = await db.select().from(schema.price);
  return schema.STRIPE_MODES.flatMap((mode) =>
  schema.PRODUCTS.flatMap((product) =>
    schema.SPREADS_OF[product].flatMap((spread: Spread) =>
      schema.CURRENCIES.map((currency) => {
        const r = rows.find((x) => x.product === product && x.spread === spread && x.currency === currency && x.mode === mode);
        const set = !!r?.stripePriceId;
        return { product, spread, currency, mode, amountMinor: set ? r.amountMinor : null, pendingMinor: r?.pendingMinor ?? (r && !set ? r.amountMinor : null), stripePriceId: r?.stripePriceId ?? null, syncError: r?.syncError ?? null, updatedAt: r?.updatedAt ?? null };
      })
    )
  ));
}

const where = (c: PriceChange) => and(eq(schema.price.product, c.product), eq(schema.price.spread, c.spread), eq(schema.price.currency, c.currency), eq(schema.price.mode, c.mode));

/**
 * Changes prices, owner only (the route checks the authenticator code). For each change: note the pending amount,
 * make the Stripe Price, then switch to it in one update and archive the old one. If Stripe refuses, the old price
 * keeps selling and the row shows Not synced. No database transaction is held across a Stripe call.
 */
export async function savePrices(db: Db, deps: PricingDeps, staff: Staff, changes: PriceChange[], now: Date): Promise<{ saved: number; failed: number }> {
  if (!can(staff.role, "pricing.edit")) throw new HttpError(403, "forbidden");
  if (changes.some((c) => !Number.isInteger(c.amountMinor) || c.amountMinor < STRIPE_MIN || c.amountMinor > STRIPE_MAX)) throw new HttpError(400, "amount_range");
  if (changes.some((c) => !deps.stripeFor(c.mode))) throw new HttpError(409, "stripe_not_connected");
  let failed = 0;
  const emailed: { what: string; from: string; to: string }[] = [];
  try {
    for (const c of changes) {
      const cfg = deps.stripeFor(c.mode)!;
      const [old] = await db.select().from(schema.price).where(where(c));
      if (old?.stripePriceId && old.amountMinor === c.amountMinor && !old.syncError) continue;
      // A new row starts unsellable (no Stripe price yet), so recording it before Stripe answers is safe.
      await db
        .insert(schema.price)
        .values({ ...c, pendingMinor: c.amountMinor, updatedBy: staff.id, updatedAt: now })
        .onConflictDoUpdate({ target: [schema.price.product, schema.price.spread, schema.price.currency, schema.price.mode], set: { pendingMinor: c.amountMinor, updatedBy: staff.id, updatedAt: now } });
      try {
        const productId = await ensureProduct(db, cfg, c.product, c.spread, c.mode);
        // The old price id is in the key, so returning to an earlier amount makes a fresh Price; a retry reuses it.
        const created = await createPrice(cfg, { product: productId, currency: c.currency, unitAmount: c.amountMinor }, `price-${c.mode}-${c.product}-${c.spread}-${c.currency}-${c.amountMinor}-${old?.stripePriceId ?? "new"}`);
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
      const from = old?.stripePriceId ? old.amountMinor : null;
      await deps.audit({ action: "pricing.change", entity: "price", entityId: `${c.product}/${c.spread}/${c.currency}`, summary: { product: c.product, spread: c.spread, currency: c.currency, mode: c.mode, from: from ?? 0, to: c.amountMinor } });
      emailed.push({ what: `${PRODUCT_NAME[c.product]}, ${SPREAD_NAME[c.spread]} (${c.mode === "live" ? "Live" : "Test"})`, from: from === null ? "not set" : money(c.currency, from), to: money(c.currency, c.amountMinor) });
    }
  } finally {
    // One email for the whole save, listing every price that changed, even if a later change failed.
    const to = emailed.length ? await ownerEmail(db) : null;
    if (to) await deps.sendMail(priceChangedEmail(to, { changes: emailed, by: staff.email, at: now }, deps.emailT));
  }
  return { saved: emailed.length, failed };
}

/** The Stripe Product for a product and spread ("Astro AI reading · One card"), made once, shared by both currencies. */
async function ensureProduct(db: Db, cfg: StripeConfig, product: Product, spread: Spread, mode: Mode): Promise<string> {
  // Test and live are separate in Stripe, so each mode has its own Product.
  const same = and(eq(schema.price.product, product), eq(schema.price.spread, spread), eq(schema.price.mode, mode));
  const [hit] = await db.select({ id: schema.price.stripeProductId }).from(schema.price).where(and(same, sql`${schema.price.stripeProductId} is not null`)).limit(1);
  if (hit?.id) return hit.id;
  const made = await createProduct(cfg, `${PRODUCT_NAME[product]} · ${SPREAD_NAME[spread]}`, `product-${mode}-${product}-${spread}`);
  await db.update(schema.price).set({ stripeProductId: made.id }).where(same);
  return made.id;
}

/**
 * Switches which Stripe mode sells readings. Owner only (the route checks the code). Going live needs the live prices
 * key and every live AI reading price synced, so live never opens half set up. Going back to test is always allowed.
 */
export async function setStripeMode(db: Db, deps: Pick<PricingDeps, "stripeFor" | "sendMail" | "audit" | "emailT">, staff: Staff, mode: Mode, now: Date): Promise<void> {
  if (!can(staff.role, "pricing.edit")) throw new HttpError(403, "forbidden");
  if (mode === "live") {
    if (!deps.stripeFor("live")) throw new HttpError(409, "stripe_not_connected");
    // The Celtic Cross is optional: unpriced, it simply isn't offered (professional reader plan, Part 5).
    const live = (await listPrices(db)).filter((p) => p.mode === "live" && p.product === "ai_reading" && p.spread !== "celtic");
    if (live.some((p) => !p.stripePriceId || p.syncError)) throw new HttpError(409, "live_prices_missing");
  }
  const { from } = await setSetting(db, staff, "stripe_mode", mode);
  if (from === mode) return;
  await deps.audit({ action: "settings.change", entity: "setting", entityId: "stripe_mode", summary: { setting: "stripe_mode", value: mode } });
  const to = await ownerEmail(db);
  const label = (m: Mode) => (m === "live" ? "Live" : "Test");
  if (to) await deps.sendMail(priceChangedEmail(to, { changes: [{ what: "Stripe mode for paid readings", from: label(from), to: label(mode) }], by: staff.email, at: now }, deps.emailT));
}
