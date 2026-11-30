import { can, getSettings } from "@astro/server";
import { BusinessClient } from "@/components/settings/BusinessClient";
import { NoAccess } from "@/components/NoAccess";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { getDb } from "@/lib/db";
import { pageStaff } from "@/lib/page";

export const metadata = { title: "Site settings" };
export const dynamic = "force-dynamic";

/** The settings this screen edits. AI spending limits live on the owner's AI settings screen. */
const KEYS = ["contact_email", "reversal_rate", "guest_daily_cap", "disclaimer_note", "social_links", "maintenance_mode"] as const;

export default async function SettingsPage() {
  const staff = await pageStaff("settings.edit");
  if (!staff) return <NoAccess />;
  const db = getDb();
  const owner = can(staff.role, "business.edit");
  const [site, business] = await Promise.all([getSettings(db, KEYS), owner ? getSettings(db, ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email"] as const) : Promise.resolve(null)]);
  return (
    <>
      <SettingsClient initial={site} />
      {business ? <BusinessClient initial={business} /> : null}
    </>
  );
}
