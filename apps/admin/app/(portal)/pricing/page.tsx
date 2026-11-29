import { getSetting } from "@astro/server";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { PricingClient } from "@/components/pricing/PricingClient";
import { getDb } from "@/lib/db";
import { getEnv, pricesStripe } from "@/lib/env";
import { pageStaff } from "@/lib/page";
import { listPrices } from "@/lib/pricing";

export const metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const staff = await pageStaff("pricing.edit");
  if (!staff) return <NoAccess />;
  const db = getDb();
  const [prices, onSale, limit, mode] = await Promise.all([listPrices(db), getSetting(db, "ai_reading_on_sale"), getSetting(db, "ai_per_person_per_day"), getSetting(db, "stripe_mode")]);
  const env = getEnv();
  return (
    <>
      <PageHeader title="Pricing" lede="What a paid reading costs, in Singapore dollars for Singapore and US dollars everywhere else. Each saved price is synced to Stripe before it's used." />
      <PricingClient prices={prices.map((p) => ({ ...p, updatedAt: p.updatedAt?.toISOString() ?? null }))} onSale={onSale} limit={limit} mode={mode} connected={{ test: Boolean(pricesStripe(env, "test")), live: Boolean(pricesStripe(env, "live")) }} />
    </>
  );
}
