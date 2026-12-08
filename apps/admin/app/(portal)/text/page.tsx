import Link from "next/link";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { TextClient } from "@/components/text/TextClient";
import { getDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { pageStaff } from "@/lib/page";
import { LegalClient } from "@/components/text/LegalClient";
import { textHref } from "@/components/text/href";
import { LanguageSwitch } from "@/components/text/LanguageSwitch";
import { LEGAL_KINDS, legalScreen, textScreen, type LegalKind, type Locale, type TextTab } from "@/lib/text";

export const metadata = { title: "Text" };
export const dynamic = "force-dynamic";

const TABS: { tab: TextTab; label: string }[] = [
  { tab: "landing", label: "Landing page" },
  { tab: "app", label: "App" },
  { tab: "email", label: "Emails" },
  { tab: "legal", label: "Legal" }
];

export default async function TextPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; lang?: string; key?: string }> }) {
  const staff = await pageStaff("text.edit");
  if (!staff) return <NoAccess />;
  const sp = await searchParams;
  const requested = sp.tab;
  const tab: TextTab = requested === "app" || requested === "email" || requested === "legal" ? requested : "landing";
  const page: LegalKind = LEGAL_KINDS.includes(sp.page as LegalKind) ? (sp.page as LegalKind) : "terms";
  // Legal pages stay English until the lawyer approves a Chinese version.
  const locale: Locale = sp.lang === "zh" && tab !== "legal" ? "zh" : "en";
  return (
    <>
      <PageHeader title="Text" lede="Every word visitors see. Your edits are drafts until you publish.">
        <div className="flex flex-wrap items-center gap-3">
          {tab === "legal" ? null : <LanguageSwitch locale={locale} href={(l) => textHref(tab, l)} />}
          <nav aria-label="Where the text appears" className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <Link prefetch={false}
                key={t.tab}
                href={textHref(t.tab, locale)}
                aria-current={t.tab === tab ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm no-underline ${t.tab === tab ? "border-accent bg-accent font-semibold text-night" : "border-accent/25 text-haze"}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
      </PageHeader>
      {tab === "legal" ? <LegalView page={page} /> : <TabView tab={tab} locale={locale} initialKey={sp.key} />}
    </>
  );
}

async function LegalView({ page }: { page: LegalKind }) {
  const screen = await legalScreen(getDb(), page);
  return <LegalClient key={page} page={page} items={screen.items} live={screen.live} history={screen.history} appUrl={getEnv().APP_URL} />;
}

async function TabView({ tab, locale, initialKey }: { tab: Exclude<TextTab, "legal">; locale: Locale; initialKey?: string }) {
  const screen = await textScreen(getDb(), tab, locale);
  return <TextClient key={`${tab}-${locale}-${initialKey ?? ""}`} tab={tab} locale={locale} initialKey={initialKey} items={screen.items} pending={screen.pending} live={screen.live} history={screen.history} appUrl={getEnv().APP_URL} />;
}
