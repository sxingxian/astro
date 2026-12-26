import { LanguageSwitch } from "@/components/LanguageSwitch";
import { Sheet } from "@/components/Sheet";
import { useEffect, useState, type ReactNode } from "react";
import { BirthdayForm, ChangePassword, CheckInsToggle, DeckChoice, NikoLink, ReversedToggle, DeleteAccount, GiveUpReader, RevokeSession, SignOutButton, TimeZoneForm } from "@/components/account/Forms";
import { DownloadData } from "@/components/account/DownloadData";
import { TwoStepSetup } from "@/components/account/TwoStepSetup";
import type { DrawDeckId } from "@astro/cards";
import { Failed, Loading, refreshData, useData } from "../data";
import { useMarseilleArt } from "../marseille";
import { useSession, useTitle, type T } from "../session";
import { formatDate, MONTHS } from "@astro/copy/dates";
import { AstroMark } from "@astro/ui";

interface AccountData {
  user: { id: string; sessionId: string; email: string; name: string; timeZone: string; timeZoneChangedAt: string | null; checkInsEnabled: boolean; readReversed?: boolean; twoFactorEnabled: boolean; birthday: string | null };
  sessions: { id: string; userAgent: string | null; createdAt: string }[];
  reader: boolean;
  /** The deck the person's own draws use (kept while it isn't offered), and whether the owner offers the choice. */
  deck: DrawDeckId;
  deckOffered: boolean;
}

// The popups a row can open. Links elsewhere open one directly: /account#two-step, /account#birthday, /account#deck.
const SHEETS = ["deck", "two-step", "password", "devices", "time-zone", "birthday", "download", "niko", "give-up", "delete"] as const;
type SheetId = (typeof SHEETS)[number];

/** A time zone's Chinese name: the general one, else the specific one, else the offset ("GMT+5" has no Chinese name). */
function zoneZh(zone: string): string {
  const name = (style: "longGeneric" | "long" | "shortOffset") => new Intl.DateTimeFormat("zh-Hans", { timeZone: zone, timeZoneName: style }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";
  return [name("longGeneric"), name("long")].find((n) => n && !/[A-Za-z]/.test(n)) ?? name("shortOffset").replace("GMT", "格林尼治时间");
}

function deviceName(ua: string | null, t: T): string {
  if (!ua) return t("app.account.unknown_device");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return t("app.account.device", { browser, os });
}

// Outline icons for the rows, one stroke style throughout.
const ICONS: Record<string, string> = {
  shield: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3zM9.5 12l2 2 3.5-4",
  key: "M15 7a4 4 0 11-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0115 7z",
  devices: "M4 6h12v9H4zM2 18h16M19 9h3v10h-3z",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z",
  cake: "M4 20h16v-7H4zM4 15c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 13V9M12 6.5c-.9-.9-.9-2 0-3 .9 1 .9 2.1 0 3z",
  lang: "M4 5h9M8.5 3v2M11 5c-1 4-3.5 7-7 8.5M6 9c1.5 2 3.5 3.5 6 4.5M13 21l4-9 4 9M14.5 18h5",
  repeat: "M4 12a8 8 0 0113.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 01-13.7 5.6L4 15M4 20v-5h5",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
  reader: "M12 4a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5",
  cards: "M8 4h9a1.5 1.5 0 011.5 1.5v12A1.5 1.5 0 0117 19H8a1.5 1.5 0 01-1.5-1.5v-12A1.5 1.5 0 018 4zM6.5 7L4.6 7.6a1.5 1.5 0 00-1 1.8l2.9 10.1"
};
const Icon = ({ name }: { name: string }) => (
  <span aria-hidden="true" className="flex size-8 flex-none items-center justify-center rounded-[9px] bg-nebula text-accent">
    <svg width="18" height="18" viewBox="0 0 24 24"><path d={ICONS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);
const Chevron = () => <span aria-hidden="true" className="text-muted">›</span>;
const ROW = "flex min-h-14 w-full items-center gap-3 border-t border-accent/10 px-4 py-2 text-left text-moon no-underline first:border-t-0";

/** One setting: its name and current value; tapping opens its popup. */
function Row({ icon, label, value, warn, onOpen }: { icon: string; label: string; value?: string; warn?: boolean; onOpen: () => void }) {
  return (
    <button type="button" className={ROW} onClick={onOpen}>
      <Icon name={icon} />
      <span className="min-w-0 flex-1">{label}</span>
      {value ? <span className={`truncate text-sm ${warn ? "text-[#F0997B]" : "text-haze"}`}>{value}</span> : null}
      <Chevron />
    </button>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`g-${id}`} className="flex scroll-mt-6 flex-col gap-2">
      <h2 id={`g-${id}`} className="m-0 ml-1 text-sm font-normal text-haze">{title}</h2>
      <div className="panel flex flex-col overflow-hidden p-0">{children}</div>
    </section>
  );
}

export default function AccountPage() {
  const { t } = useSession();
  useTitle(t("app.account.meta"));
  const { data, error } = useData<AccountData>("/api/account");
  const niko = useData<{ linkedAt: string | null }>("/api/account/niko").data;
  const [sheet, setSheet] = useState<SheetId | null>(null);
  // The deck choice's sample card is drawn in Astro Marseille's line art, fetched only while the choice is offered.
  // The page doesn't wait for it: the sample stays plain until it arrives, or if it fails.
  const art = useMarseilleArt(data?.deckOffered === true, { optional: true });
  useEffect(() => {
    const fromHash = () => {
      const hash = window.location.hash.slice(1);
      if ((SHEETS as readonly string[]).includes(hash)) setSheet(hash as SheetId);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { user, sessions, reader } = data;
  // Closing a popup re-reads the account, so each row shows what was just saved. A popup closes only itself: the
  // browser reports a close a moment late, by which time a link may already have opened another one.
  const close = (id: SheetId) => {
    setSheet((s) => (s === id ? null : s));
    if (window.location.hash === `#${id}`) history.replaceState(null, "", window.location.pathname);
    refreshData();
  };
  const popup = (id: SheetId, title: string, body: ReactNode) => <Sheet id={id} title={title} open={sheet === id} onClose={() => close(id)}>{body}</Sheet>;
  const [bm, bd] = (user.birthday ?? "").split("-").map(Number);
  const birthday = bm && bd ? (t.locale === "zh" ? `${bm}月${bd}日` : `${String(bd).padStart(2, "0")} ${MONTHS[bm - 1]}`) : t("app.account.not_set");
  // The city in English ("Singapore"); in Chinese, the zone's own Chinese name (新加坡标准时间, 协调世界时).
  const zone = t.locale === "zh" ? zoneZh(user.timeZone) : user.timeZone.split("/").pop()!.replaceAll("_", " ");

  return (
    <div data-page className="flex page-narrow flex-col gap-6">
      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex size-12 flex-none items-center justify-center rounded-full bg-nebula font-display text-2xl text-accent">{user.name.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0">
          <h1 className="m-0 font-display text-3xl font-light">{t("app.account.title")}</h1>
          <p className="m-0 truncate text-sm text-haze">{user.email} · {t("app.account.verified")}</p>
        </div>
      </header>

      <Group id="security" title={t("app.account.security")}>
        <Row icon="shield" label={t("app.account.two_step")} value={t(user.twoFactorEnabled ? "app.account.on" : "app.account.off")} warn={!user.twoFactorEnabled} onOpen={() => setSheet("two-step")} />
        <Row icon="key" label={t("app.account.password")} onOpen={() => setSheet("password")} />
        <Row icon="devices" label={t("app.account.devices")} value={String(sessions.length)} onOpen={() => setSheet("devices")} />
      </Group>

      <Group id="preferences" title={t("app.account.preferences")}>
        {data.deckOffered ? <Row icon="cards" label={t("app.deck.am.account_title")} value={t(data.deck === "astro" ? "app.deck.astro" : "app.deck.am.name")} onOpen={() => setSheet("deck")} /> : null}
        <Row icon="globe" label={t("app.account.tz")} value={zone} onOpen={() => setSheet("time-zone")} />
        <Row icon="cake" label={t("app.account.birthday")} value={birthday} onOpen={() => setSheet("birthday")} />
        <div className={ROW}>
          <Icon name="lang" />
          <span className="min-w-0 flex-1">{t("app.language.label")}</span>
          <LanguageSwitch row />
        </div>
        <div className={`${ROW} [&>div]:flex-1`}>
          <Icon name="repeat" />
          <CheckInsToggle enabled={user.checkInsEnabled} />
        </div>
        <div className={`${ROW} [&>div]:flex-1`}>
          <Icon name="cards" />
          <ReversedToggle enabled={user.readReversed ?? true} />
        </div>
      </Group>

      <Group id="privacy" title={t("app.account.privacy")}>
        <Row icon="download" label={t("app.privacy.download")} onOpen={() => setSheet("download")} />
        {niko ? <Row icon="link" label={t("app.account.niko")} value={t(niko.linkedAt ? "app.account.niko_linked" : "app.account.niko_off")} onOpen={() => setSheet("niko")} /> : null}
        <a href="/promise" className={ROW}>
          <span aria-hidden="true" className="flex size-8 flex-none items-center justify-center rounded-[9px] bg-nebula"><AstroMark size={16} /></span>
          <span className="flex-1">{t("app.promise.link")}</span>
          <Chevron />
        </a>
        {reader ? <Row icon="reader" label={t("app.account.give_up")} onOpen={() => setSheet("give-up")} /> : null}
      </Group>

      <div className="flex flex-col items-center gap-2">
        <div className="w-full [&>button]:w-full"><SignOutButton /></div>
        <button type="button" className="min-h-11 px-4 text-sm text-error" onClick={() => setSheet("delete")}>{t("app.account.delete")}</button>
      </div>

      {data.deckOffered ? popup("deck", t("app.deck.am.account_title"), <DeckChoice current={data.deck} art={art} labelledBy="deck-h" />) : null}
      {popup("two-step", t("app.account.two_step"), <TwoStepSetup enabled={user.twoFactorEnabled} />)}
      {popup("password", t("app.account.password"), <ChangePassword onCancel={() => close("password")} />)}
      {popup(
        "devices",
        t("app.account.devices"),
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {sessions.map((s) => (
            <li key={s.id} className="flex min-h-11 items-center justify-between gap-3">
              <span>{deviceName(s.userAgent, t)}<span className="block text-sm text-muted">{s.id === user.sessionId ? t("app.account.this_device") : t("app.account.since", { date: formatDate(s.createdAt, user.timeZone, t.locale) })}</span></span>
              {s.id === user.sessionId ? null : <RevokeSession sessionId={s.id} device={deviceName(s.userAgent, t)} />}
            </li>
          ))}
        </ul>
      )}
      {popup("time-zone", t("app.account.tz"), <TimeZoneForm current={user.timeZone} zones={Intl.supportedValuesOf("timeZone")} />)}
      {popup("birthday", t("app.account.birthday"), <BirthdayForm current={user.birthday} />)}
      {popup("download", t("app.privacy.download"), <DownloadData />)}
      {niko ? popup("niko", t("app.account.niko"), <NikoLink linked={Boolean(niko.linkedAt)} onChange={refreshData} />) : null}
      {reader ? popup("give-up", t("app.account.give_up"), <GiveUpReader onCancel={() => close("give-up")} />) : null}
      {popup(
        "delete",
        t("app.account.delete"),
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.privacy.delete_account_body")}</p>
          <DeleteAccount onCancel={() => close("delete")} />
        </div>
      )}
    </div>
  );
}
