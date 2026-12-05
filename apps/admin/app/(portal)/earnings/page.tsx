import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { EarningsClient } from "@/components/earnings/EarningsClient";
import { getDb } from "@/lib/db";
import { monthEarnings } from "@/lib/earnings";
import { pageStaff } from "@/lib/page";

export const metadata = { title: "Earnings" };
export const dynamic = "force-dynamic";

/** The first of this month in Singapore, as YYYY-MM-01. */
const thisMonth = () => `${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" }).slice(0, 7)}-01`;

export default async function EarningsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await pageStaff("earnings.pay");
  if (!staff) return <NoAccess />;
  const q = await searchParams;
  const raw = Array.isArray(q.month) ? q.month[0] : q.month;
  const month = raw && /^\d{4}-\d{2}-01$/.test(raw) ? raw : thisMonth();
  return (
    <>
      <PageHeader title="Earnings" lede="What readers earned, net of refunds. Pay them outside Astro, then mark paid, and the reader is emailed." />
      <EarningsClient key={month} month={month} current={thisMonth()} rows={await monthEarnings(getDb(), staff, month)} />
    </>
  );
}
