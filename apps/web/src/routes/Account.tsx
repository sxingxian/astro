import { LanguageSwitch } from "@/components/LanguageSwitch";
import type { ReactNode } from "react";
import { BirthdayForm, ChangePassword, CheckInsToggle, DeckChoice, DeleteAccount, GiveUpReader, RevokeSession, SignOutButton, TimeZoneForm } from "@/components/account/Forms";
import { DownloadData } from "@/components/account/DownloadData";
import { TwoStepSetup } from "@/components/account/TwoStepSetup";
import type { DrawDeckId } from "@astro/cards";
import { Failed, Loading, useData } from "../data";
import { useMarseilleArt } from "../marseille";
import { useSession, useTitle, type T } from "../session";
import { formatDate } from "@astro/copy/dates";
import { AstroMark } from "@astro/ui";

interface AccountData {
  user: { id: string; sessionId: string; email: string; name: string; timeZone: string; timeZoneChangedAt: string | null; checkInsEnabled: boolean; twoFactorEnabled: boolean; birthday: string | null };
  sessions: { id: string; userAgent: string | null; createdAt: string }[];
  reader: boolean;
  /** The deck the person's own draws use (kept while it isn't offered), and whether the owner offers the choice. */
  deck: DrawDeckId;
  deckOffered: boolean;
}

// Ported from apps/app/app/account/page.tsx (same markup); data from GET /api/account.
function deviceName(ua: string | null, t: T): string {
  if (!ua) return t("app.account.unknown_device");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return t("app.account.device", { browser, os });
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`g-${id}`} className="flex scroll-mt-6 flex-col gap-2">
      <h2 id={`g-${id}`} className="m-0 ml-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{title}</h2>
      <div className="panel flex flex-col gap-5 p-5">{children}</div>
    </section>
  );
}

export default function AccountPage() {
  const { t } = useSession();
  useTitle(t("app.account.meta"));
  const { data, error } = useData<AccountData>("/api/account");
  // The deck choice's sample card is drawn in Astro Marseille's line art, fetched only while the choice is offered.
  // The page doesn't wait for it: the sample stays plain until it arrives, or if it fails.
  const art = useMarseilleArt(data?.deckOffered === true, { optional: true });
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { user, sessions, reader } = data;
  const zones = Intl.supportedValuesOf("timeZone");

  return (
    <div data-page className="flex flex-col gap-7">
      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-nebula font-display text-2xl text-accent">{user.name.slice(0, 1).toUpperCase()}</span>
        <div>
          <h1 className="m-0 font-display text-3xl font-medium">{t("app.account.title")}</h1>
          <p className="m-0 text-sm text-haze">{user.email} · {t("app.account.verified")}</p>
        </div>
      </header>

      {data.deckOffered ? (
        <Group id="deck" title={t("app.deck.am.account_title")}>
          <DeckChoice current={data.deck} art={art} labelledBy="g-deck" />
        </Group>
      ) : null}

      <Group id="security" title={t("app.account.security")}>
        <div id="two-step" className="flex flex-col gap-3 scroll-mt-6"><h3 className="m-0 text-base font-semibold">{t("app.account.two_step")}</h3><TwoStepSetup enabled={user.twoFactorEnabled} /></div>
        <div className="flex flex-col gap-3"><h3 className="m-0 text-base font-semibold">{t("app.account.password")}</h3><ChangePassword /></div>
      </Group>

      <Group id="devices" title={t("app.account.devices")}>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {sessions.map((s) => (
            <li key={s.id} className="flex min-h-11 items-center justify-between gap-3">
              <span>{deviceName(s.userAgent, t)}<span className="block text-sm text-muted">{s.id === user.sessionId ? t("app.account.this_device") : t("app.account.since", { date: formatDate(s.createdAt, user.timeZone, t.locale) })}</span></span>
              {s.id === user.sessionId ? null : <RevokeSession sessionId={s.id} device={deviceName(s.userAgent, t)} />}
            </li>
          ))}
        </ul>
      </Group>

      <Group id="preferences" title={t("app.account.preferences")}>
        <TimeZoneForm current={user.timeZone} zones={zones} />
        <CheckInsToggle enabled={user.checkInsEnabled} />
        <div className="border-t border-accent/10 pt-4">
          <BirthdayForm current={user.birthday} />
        </div>
        <div className="border-t border-accent/10 pt-4">
          <LanguageSwitch note />
        </div>
      </Group>

      {reader ? (
        <Group id="reader" title={t("app.account.reader")}>
          <GiveUpReader />
        </Group>
      ) : null}

      <SignOutButton />

      <a href="/promise" className="panel flex min-h-14 items-center justify-between gap-3 px-5 text-moon no-underline">
        <span className="flex items-center gap-2.5">
          <AstroMark size={16} />
          {t("app.promise.link")}
        </span>
        <span aria-hidden="true" className="text-muted">›</span>
      </a>

      <Group id="privacy" title={t("app.account.privacy")}>
        <DownloadData />
        <div className="flex flex-col gap-3 border-t border-accent/10 pt-4">
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.privacy.delete_account_body")}</p>
          <DeleteAccount />
        </div>
      </Group>
    </div>
  );
}
