import { getSettings } from "@astro/server";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { NumbersClient } from "@/components/numbers/NumbersClient";
import { getDb } from "@/lib/db";
import { methodWeeks, weightsState } from "@/lib/numbers";
import { pageStaff } from "@/lib/page";

export const metadata = { title: "Numbers" };
export const dynamic = "force-dynamic";

export default async function NumbersPage() {
  const staff = await pageStaff("numbers.edit");
  if (!staff) return <NoAccess />;
  const db = getDb();
  const [state, { numbers_enabled: on }, weeks] = await Promise.all([weightsState(db, staff), getSettings(db, ["numbers_enabled"] as const), methodWeeks(db, staff)]);
  return (
    <>
      <PageHeader title="Numbers" lede="The points each layer gives a digit, for people's own numbers and for the numbers for a date. Owner only; publishing asks for your code." />
      <NumbersClient initial={state} on={on} weeks={weeks} />
    </>
  );
}
