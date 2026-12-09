import { getSettings } from "@astro/server";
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
  // Two lookups: the price rows, and every setting this page shows in one query.
  const [prices, s] = await Promise.all([
    listPrices(db),
    getSettings(db, ["ai_reading_on_sale", "ziwei_ai_on_sale", "ai_per_person_per_day", "own_ai_per_person_per_day", "stripe_mode", "challenge_mode", "reader_reading_on_sale", "reader_per_person_per_day", "reader_accept_hours", "reader_hold_hours", "reader_deadline_hours", "follow_up_days", "reader_share_percent", "ziwei_reader_on_sale", "ziwei_reader_deadline_hours"] as const)
  ]);
  const { ai_reading_on_sale: onSale, ziwei_ai_on_sale: ziweiOnSale, ai_per_person_per_day: limit, own_ai_per_person_per_day: ownLimit, stripe_mode: mode, challenge_mode: challengeMode, ziwei_reader_on_sale: zwOnSale, ziwei_reader_deadline_hours: zwHours, ...readerSettings } = s;
  const env = getEnv();
  return (
    <>
      <PageHeader title="Pricing" lede="What a paid reading costs, in Singapore dollars for Singapore and US dollars everywhere else. Each saved price is synced to Stripe before it's used." />
      <PricingClient prices={prices.map((p) => ({ ...p, updatedAt: p.updatedAt?.toISOString() ?? null }))} onSale={onSale} limit={limit} ownLimit={ownLimit} mode={mode} connected={{ test: Boolean(pricesStripe(env, "test")), live: Boolean(pricesStripe(env, "live")) }} readerSettings={readerSettings} challengeMode={challengeMode} ziweiOnSale={ziweiOnSale} ziweiReader={{ onSale: zwOnSale, deadlineHours: zwHours }} />
    </>
  );
}
