/** Paid readings' money: which currency a person pays in, and how amounts read. Amounts are in minor units (cents). */
export type Currency = "sgd" | "usd";

/** Stripe's own limits for one charge in SGD or USD. Astro sets no bounds of its own (owner, 29 Nov). */
export const STRIPE_MIN_MINOR = 50;
export const STRIPE_MAX_MINOR = 99_999_999;

/** SGD for Singapore, USD everywhere else (owner, 29 Nov). From Cloudflare's country for the request. */
export const currencyFor = (country: string | null | undefined): Currency => (country?.toUpperCase() === "SG" ? "sgd" : "usd");

const SYMBOL: Record<Currency, string> = { sgd: "S$", usd: "US$" };

/** "S$ 4.00", "US$ 1,234.56". */
export function formatMoney(minor: number, currency: Currency): string {
  const n = (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${SYMBOL[currency]} ${n}`;
}
