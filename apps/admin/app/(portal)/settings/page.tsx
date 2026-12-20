import { deckNumeral, getCard } from "@astro/cards";
import { localDay, nextOpen, SEASON_KINDS } from "@astro/draw";
import { can, getSettings } from "@astro/server";
import { CardFace } from "@astro/ui";
import { marseilleArt } from "@astro/ui/marseille";
import { OracleFace } from "@astro/ui/oracle";
import { BusinessClient } from "@/components/settings/BusinessClient";
import { NoAccess } from "@/components/NoAccess";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { apiKeys } from "@/lib/api-keys";
import { getDb } from "@/lib/db";
import { pageStaff } from "@/lib/page";
import { marseilleTitles } from "@/lib/text";

export const metadata = { title: "Site settings" };
export const dynamic = "force-dynamic";

/** The settings this screen edits. AI spending limits live on the owner's AI settings screen. */
const KEYS = ["contact_email", "reversal_rate", "guest_daily_cap", "disclaimer_note", "social_links", "maintenance_mode", "season_lny", "season_mid_autumn", "season_new_year", "season_birthday", "astro_marseille", "guidance_cards", "oracle_readings", "telegram_partner_on", "ziwei_enabled", "numbers_enabled"] as const;

const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
/** "05 Feb – 20 Feb 2027": the window open now or next, as calendar days. */
const span = (w: { opens: string; closes: string }) => `${short(w.opens)} ${w.opens.slice(0, 4) === w.closes.slice(0, 4) ? "" : `${w.opens.slice(0, 4)} `}– ${short(w.closes)} ${w.closes.slice(0, 4)}`;

export default async function SettingsPage() {
  const staff = await pageStaff("settings.edit");
  if (!staff) return <NoAccess />;
  const db = getDb();
  const owner = can(staff.role, "business.edit");
  const [site, business, keys] = await Promise.all([getSettings(db, KEYS), owner ? getSettings(db, ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email"] as const) : Promise.resolve(null), apiKeys()]);
  // La Justice, Trois de Coupes, Roi de Deniers: a numbered trump with a title, a pip, a court card.
  const titles = await marseilleTitles(db, "en");
  const preview = (
    <ul className="m-0 flex list-none flex-wrap gap-4 p-0" aria-label="Astro Marseille preview">
      {["justice", "three-of-cups", "king-of-pentacles"].map((id) => (
        <li key={id}>
          <CardFace id={id} size="sm" art={marseilleArt[id]} deck={{ numeral: deckNumeral("astro_marseille", getCard(id)), title: titles.get(id) ?? null }} />
        </li>
      ))}
    </ul>
  );
  // One card from each Astro Oracle set (board G11).
  const oraclePreview = (
    <ul className="m-0 flex list-none flex-wrap gap-4 p-0" aria-label="Astro Oracle preview">
      {["oracle-courage", "oracle-patience", "oracle-hope", "oracle-connection"].map((id) => (
        <li key={id}>
          <OracleFace id={id} size="sm" />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <SettingsClient keys={keys} marseillePreview={preview} oraclePreview={oraclePreview} initial={site} nextOpen={Object.fromEntries(SEASON_KINDS.map((k) => {
        const w = nextOpen(k, localDay(new Date(), "Asia/Singapore"));
        return [k, k === "birthday" ? "Each person's own dates" : w ? span(w) : "No dates after 2035 yet"];
      }))} />
      {business ? <BusinessClient initial={business} /> : null}
    </>
  );
}
