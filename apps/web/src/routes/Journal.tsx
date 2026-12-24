import { drawnNames, spreadLabel } from "../cards";
import { oracleName } from "@astro/cards";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { JournalEntry, JournalFilter, JournalItem, ZiweiJournalItem } from "@astro/app-core/journal";
import type { Palace } from "@astro/ziwei";
import { Failed, Loading, useData } from "../data";
import { journalData } from "../screens";
import { useSession, useTitle } from "../session";
import { Calendar } from "../journal/Calendar";
import { monthsBeside } from "../journal/calendar";
import { JournalSwitch } from "../shell/JournalSwitch";
import { PageHead } from "../shell/PageHead";
import { formatDate, formatMonth } from "@astro/copy/dates";
import { deckTagKey } from "@/components/DeckTag";

// The Journal as a calendar (Horizon, stage 3): one month, each day showing its card, then the chosen day's readings.
const FILTERS = [
  { key: "all", label: "app.journal.filter_all" },
  { key: "one", label: "app.journal.one" },
  { key: "three", label: "app.journal.three" },
  { key: "oracle", label: "app.journal.filter_oracle" },
  { key: "paid", label: "app.journal.paid_filter" },
  { key: "own", label: "app.journal.filter_own" },
  { key: "ziwei", label: "app.journal.filter_ziwei" }
] as const satisfies readonly { key: JournalFilter; label: string }[];

// Astro's palace names for list titles, kept here so the Journal doesn't load the Zi Wei library or city list.
const PALACE_ZH: Record<Palace, string> = { life: "命宫", siblings: "兄弟", partner: "夫妻", children: "子女", wealth: "财帛", health: "疾厄", travel: "迁移", friends: "交友", career: "官禄", home: "田宅", inner: "福德", parents: "父母" };
const PALACE_EN: Record<Palace, string> = { life: "Life", siblings: "Siblings", partner: "Partner", children: "Children", wealth: "Wealth", health: "Health", travel: "Travel", friends: "Friends", career: "Career", home: "Home", inner: "Inner life", parents: "Parents" };

type T = ReturnType<typeof useSession>["t"];

/** One line of the list: when and what kind, then its name, large. */
function Row({ href, meta, name, badge, children }: { href: string; meta: string; name: string; badge?: ReactNode; children?: ReactNode }) {
  return (
    <a href={href} className="line-row">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] leading-snug text-haze">{meta}</span>
        <span className="line-name">{name}</span>
        {children}
      </span>
      {badge}
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="flex-none text-haze"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </a>
  );
}

/** A Zi Wei entry or reading in the list (Part C3). */
function ZiweiRow({ it, t }: { it: ZiweiJournalItem; t: T }) {
  const z = it.ziwei;
  const palace = (p: string) => (t.locale === "zh" ? PALACE_ZH[p as Palace] : PALACE_EN[p as Palace]) ?? p;
  const reading = z.kind === "reading";
  const name = reading ? z.question || t(`app.chart.ask_name_${z.scope}`) : t(z.kind === "month" ? "app.chart.month_title" : "app.chart.day_title", { palace: palace(z.palace) });
  const sub = reading ? (z.question ? `${t("app.journal.ai_reading")} · ${t(`app.chart.ask_name_${z.scope}`)}` : t("app.journal.ai_reading")) : t(z.kind === "month" ? "app.chart.month_eyebrow" : "app.chart.day_eyebrow");
  return <Row href={reading ? `/chart/reading/${it.id}` : `/journal/ziwei/${it.id}`} meta={`${formatDate(it.localDay, "UTC", t.locale)} · ${t("app.journal.ziwei_chip")} · ${sub}`} name={name} badge={reading ? <Badge kind={badgeOf(z.status)} t={t} /> : null} />;
}

type Waiting = { id: string; spread: "one" | "three"; service?: "tarot" | "oracle"; question: string; status: string; kind: "ai" | "reader" };

/** A paid reading's status in the list (mockup P6). */
type BadgeKind = "ready" | "writing" | "refunding" | "refunded" | "pick" | "waiting" | "with_reader" | "follow_up";

/** The badge for a paid reading's status, AI or real reader. */
function badgeOf(status: string): BadgeKind {
  if (status === "ready" || status === "answered") return "ready";
  if (status === "refunded" || status === "refunding" || status === "follow_up") return status;
  if (status === "picking") return "pick";
  if (status === "offered" || status === "queued") return "waiting";
  if (status === "claimed" || status === "reader_picking" || status === "checking") return "with_reader";
  return "writing";
}

function Badge({ kind, t }: { kind: BadgeKind; t: T }) {
  const tone = kind === "ready" ? "border-ok/35 bg-ok/10 text-ok" : kind === "refunded" || kind === "refunding" ? "border-accent/35 bg-accent/10 text-accent" : kind === "pick" ? "border-accent/45 text-moon" : "border-haze/35 text-haze";
  return <span className={`flex-none whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs ${tone}`}>{t(`app.journal.badge_${kind}`)}</span>;
}

/** The tag's wording for an entry's deck: the person's Medieval Feathers deck or Astro Marseille; none for Astro's. */
const deckOf = (it: JournalItem) => deckTagKey(it.physicalDeck ?? it.drawDeck);

/** A tarot or oracle reading in the list. */
function ReadingRow({ it, t }: { it: JournalItem; t: T }) {
  const meta = [
    formatDate(it.localDay, "UTC", t.locale),
    it.own ? t("app.journal.own_reading") : null,
    it.own?.aiCount || it.season?.aiCount ? t("app.journal.ai_reading") : null,
    it.paid ? t(it.paid.kind === "reader" ? "app.journal.reader_reading" : "app.journal.ai_reading") : null,
    `${spreadLabel(it, t)}${it.private ? t("app.journal.private_suffix") : ""}`,
    deckOf(it) ? t(deckOf(it)!) : null
  ];
  const g = it.guidance;
  return (
    <Row
      href={it.own && !it.paid ? `/own/${it.id}` : it.paid ? `/ask/${it.paid.id}` : it.season ? `/season/${it.id}` : `/reading/${it.id}`}
      meta={meta.filter(Boolean).join(" · ")}
      name={it.paid ? it.paid.question || t("app.paid.general") : it.own?.question ?? drawnNames(it, t)}
      badge={it.paid ? <Badge kind={badgeOf(it.paid.status)} t={t} /> : null}
    >
      {g && (g.card || g.typed) ? (
        <span data-testid="guidance-chip" className="text-[15px] text-gold">
          {g.card && g.then
            ? t("app.guidance.chip_both", { theme: oracleName(g.card, t.locale), advice: oracleName(g.then, t.locale) })
            : t("app.guidance.chip", { role: t(g.role === "theme" || g.role === "both" ? "app.guidance.theme" : "app.guidance.advice"), name: g.card ? oracleName(g.card, t.locale) : g.typed! })}
        </span>
      ) : null}
      {it.note ? <span className="truncate text-[15px] text-haze">{t("app.journal.note_prefix", { note: it.note })}</span> : null}
    </Row>
  );
}

interface Month {
  month: string;
  today: string;
  months: string[];
  items: JournalEntry[];
  waiting: Waiting[];
}

const Arrow = ({ to, label, d }: { to: string | null; label: string; d: string }) =>
  to ? (
    <a href={to} aria-label={label} className="grid size-11 flex-none place-items-center text-moon"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></a>
  ) : (
    <span aria-hidden="true" className="grid size-11 flex-none place-items-center text-nebula"><svg width="20" height="20" viewBox="0 0 24 24"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
  );

export default function JournalPage() {
  const { t, features } = useSession();
  useTitle(t("app.journal.meta"));
  const [sp, setSp] = useSearchParams();
  const f = sp.get("filter");
  const filter: JournalFilter = FILTERS.find((x) => x.key === f)?.key ?? "all";
  const { data, error } = useData<Month>(journalData(sp));
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { month, today, items, waiting } = data;
  const name = formatMonth(month, t.locale);
  const { older, newer } = monthsBeside(month, data.months, today.slice(0, 7));
  const at = (to: { month?: string | null; filter?: string }) => {
    const q = new URLSearchParams({ ...((to.filter ?? filter) === "all" ? {} : { filter: to.filter ?? filter }), ...(to.month && to.month !== today.slice(0, 7) ? { month: to.month } : {}) });
    return `/journal${q.size ? `?${q}` : ""}`;
  };
  // The chosen day stays in the address, so Back from a reading returns to it. Today is chosen first; a filter starts on the whole month.
  const asked = sp.get("day");
  const day = [asked ?? (filter === "all" ? today : null)].find((d) => d && items.some((it) => it.localDay === d)) ?? null;
  const choose = (d: string | null) => {
    const q = new URLSearchParams(sp);
    q.set("day", d ?? "all");
    setSp(q, { replace: true, preventScrollReset: true });
  };
  const shown = day ? items.filter((it) => it.localDay === day) : items;

  return (
    <div data-page className="flex flex-col gap-2">
      <PageHead title={<><span className="sr-only">{t("app.journal.title")}{t.locale === "zh" ? "，" : ", "}</span>{name}</>}>
        <JournalSwitch current="readings" />
      </PageHead>
      <div className="flex items-center gap-2">
        {/* One line that scrolls sideways where it's too long. */}
        <nav aria-label={t("app.journal.filter_label")} className="word-row">
          {FILTERS.filter((x) => x.key !== "ziwei" || features?.ziwei).map((x) => (
            <a key={x.key} href={at({ filter: x.key, month })} aria-current={x.key === filter ? "page" : undefined} className="word-tab">{t(x.label)}</a>
          ))}
          {/* Numbers keeps its own history (the days opened with a Daily pass): the word opens it. */}
          {features?.numbers ? <a href="/numbers/history" className="word-tab">{t("app.tabs.numbers")}</a> : null}
        </nav>
        <span className="-mr-3 flex flex-none">
          <Arrow to={older && at({ month: older })} label={t("app.journal.month_go", { month: older ? formatMonth(older, t.locale) : "" })} d="M15 5l-7 7 7 7" />
          <Arrow to={newer && at({ month: newer })} label={t("app.journal.month_go", { month: newer ? formatMonth(newer, t.locale) : "" })} d="M9 5l7 7-7 7" />
        </span>
      </div>
      {waiting.length ? (
        <section aria-labelledby="waiting-h" className="mb-3">
          <h2 id="waiting-h" className="m-0 text-[15px] font-medium text-moon">{t("app.journal.paid_waiting")}</h2>
          <ul className="line-list">
            {waiting.map((w) => (
              <li key={w.id}>
                <Row
                  href={w.status === "picking" ? `/ask/${w.id}/pick` : `/ask/${w.id}`}
                  meta={`${t(w.kind === "reader" ? "app.journal.reader_reading" : "app.journal.ai_reading")} · ${t(w.service === "oracle" ? (w.spread === "one" ? "app.journal.oracle_one" : "app.journal.oracle_three") : w.spread === "one" ? "app.journal.one" : "app.journal.three")}`}
                  name={w.question || t("app.paid.general")}
                  badge={<Badge kind={badgeOf(w.status)} t={t} />}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="journal">
        <Calendar month={month} today={today} items={items} day={day} onDay={choose} />
        <section aria-live="polite" aria-label={day ? formatDate(day, "UTC", t.locale) : name} className="flex flex-col gap-4">
          {shown.length ? (
            <ul className="line-list">
              {shown.map((it) => <li key={it.id}>{"ziwei" in it ? <ZiweiRow it={it} t={t} /> : <ReadingRow it={it} t={t} />}</li>)}
            </ul>
          ) : data.months.length ? (
            <p className="m-0 text-haze">{t("app.journal.empty_month", { month: name })}</p>
          ) : (
            <p className="m-0 text-haze">{t("app.journal.empty_before")} <a href="/today">{t("app.journal.empty_link")}</a> {t("app.journal.empty_after")}</p>
          )}
          <div className="flex flex-wrap gap-2.5">
            {day && items.length > shown.length ? <button type="button" className="btn-ghost flex-1 whitespace-nowrap" onClick={() => choose(null)}>{t("app.journal.show_month", { month: name })}</button> : null}
            <a href="/own/new" className="btn-ghost flex-1 whitespace-nowrap">{t("app.journal.log_own")}</a>
          </div>
        </section>
      </div>
    </div>
  );
}
