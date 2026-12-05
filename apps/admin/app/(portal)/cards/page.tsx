import { can } from "@astro/server";
import { CardsClient } from "@/components/cards/CardsClient";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { getDb } from "@/lib/db";
import { pageStaff } from "@/lib/page";
import { LanguageSwitch } from "@/components/text/LanguageSwitch";
import { cardScreen, type Locale, type ScreenDeck } from "@/lib/text";

export const metadata = { title: "Card library" };
export const dynamic = "force-dynamic";

const GROUPS = new Set(["majors", "wands", "cups", "swords", "pentacles"]);

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ card?: string; group?: string; lang?: string; deck?: string }> }) {
  const staff = await pageStaff("meanings.view");
  if (!staff) return <NoAccess />;
  const sp = await searchParams;
  const group = sp.group && GROUPS.has(sp.group) ? sp.group : "majors";
  const first = sp.card ?? (group === "majors" ? "the-fool" : `ace-of-${group}`);
  const locale: Locale = sp.lang === "zh" ? "zh" : "en";
  const deck: ScreenDeck = sp.deck === "astro_marseille" ? "astro_marseille" : "astro";
  const screen = await cardScreen(getDb(), first, locale, deck);
  const canEdit = can(staff.role, "meanings.edit") && can(staff.role, "meanings.publish");
  return (
    <>
      <PageHeader title="Card library" badge="Only the owner publishes" lede="The fixed meaning of each card. Admins can view it but not change it.">
        <LanguageSwitch locale={locale} href={(l) => `/cards?card=${screen.card.id}${deck === "astro_marseille" ? "&deck=astro_marseille" : ""}${l === "zh" ? "&lang=zh" : ""}`} />
      </PageHeader>
      <CardsClient
        key={`${deck}-${screen.card.id}-${locale}`}
        locale={locale}
        deck={deck}
        cards={screen.cards}
        group={screen.cards.find((c) => c.id === screen.card.id)?.group ?? group}
        card={screen.card}
        fields={screen.fields}
        pending={screen.pending}
        live={screen.live}
        history={screen.history}
        canEdit={canEdit}
      />
    </>
  );
}
