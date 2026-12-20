import { drawnNames, spreadLabel } from "../cards";
import { oracleName } from "@astro/cards";
import { useSearchParams } from "react-router";
import type { JournalEntry, JournalFilter, JournalItem, ZiweiJournalItem } from "@astro/app-core/journal";
import type { Palace } from "@astro/ziwei";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { JournalSwitch } from "../shell/JournalSwitch";
import { formatDate } from "@astro/copy/dates";
import { deckTagKey } from "@/components/DeckTag";

// Ported from apps/app/app/journal/page.tsx (same markup); data from GET /api/journal.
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

/** A Zi Wei entry or reading in the list (Part C3). */
function ZiweiRow({ it, t }: { it: ZiweiJournalItem; t: T }) {
  const z = it.ziwei;
  const palace = (p: string) => (t.locale === "zh" ? PALACE_ZH[p as Palace] : PALACE_EN[p as Palace]) ?? p;
  const href = z.kind === "reading" ? `/chart/reading/${it.id}` : `/journal/ziwei/${it.id}`;
  const title = z.kind === "reading" ? z.question || t(`app.chart.ask_name_${z.scope}`) : t(z.kind === "month" ? "app.chart.month_title" : "app.chart.day_title", { palace: palace(z.palace) });
  const sub = z.kind === "reading" ? (z.question ? `${t("app.journal.ai_reading")} · ${t(`app.chart.ask_name_${z.scope}`)}` : t("app.journal.ai_reading")) : t(z.kind === "month" ? "app.chart.month_eyebrow" : "app.chart.day_eyebrow");
  return (
    <a href={href} className="panel flex h-full items-center gap-3.5 p-3.5 text-moon no-underline">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs text-muted">{formatDate(it.localDay, "UTC", t.locale)} · {sub}</span>
        <span className="truncate font-display text-xl leading-tight">{title}</span>
        <span className="self-start rounded-full border border-accent/45 px-2 py-0.5 text-[11px] text-accent">{t("app.journal.ziwei_chip")}</span>
      </div>
      {z.kind === "reading" ? <Badge kind={badgeOf(z.status)} t={t} /> : null}
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#7E8BA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </a>
  );
}

type Waiting = { id: string; spread: "one" | "three"; service?: "tarot" | "oracle" | "ziwei"; question: string; status: string; kind: "ai" | "reader" };
type T = ReturnType<typeof useSession>["t"];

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

export default function JournalPage() {
  const { t, features } = useSession();
  useTitle(t("app.journal.meta"));
  const [sp] = useSearchParams();
  const f = sp.get("filter");
  const filter: JournalFilter = f === "one" || f === "three" || f === "oracle" || f === "paid" || f === "own" || f === "ziwei" ? f : "all";
  const cursor = sp.get("cursor");
  const { data, error } = useData<{ items: JournalEntry[]; nextCursor: string | null; waiting?: Waiting[] }>(`/api/journal?${new URLSearchParams({ filter, ...(cursor ? { cursor } : {}) })}`);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { items, nextCursor } = data;
  const waiting = data.waiting ?? [];

  return (
    <div data-page className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.journal.title")}</h1>
        <a href="/own/new" className="btn-ghost max-sm:w-full">{t("app.journal.log_own")}</a>
      </div>
      <JournalSwitch current="readings" />
      {/* Phones and tablets: one line that scrolls sideways, edge to edge; desktop: wraps. */}
      <nav aria-label={t("app.journal.filter_label")} className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
        {FILTERS.filter((f) => f.key !== "ziwei" || features?.ziwei).map((f) => (
          <a key={f.key} href={f.key === "all" ? "/journal" : `/journal?filter=${f.key}`} aria-current={f.key === filter ? "page" : undefined} className="chip">{t(f.label)}</a>
        ))}
        {/* Numbers keeps its own history (the days opened with a Daily pass): the chip opens it. */}
        {features?.numbers ? <a href="/numbers/history" className="chip">{t("app.tabs.numbers")}</a> : null}
      </nav>
      {waiting.length ? (
        <section aria-labelledby="waiting-h" className="flex flex-col gap-2.5">
          <h2 id="waiting-h" className="m-0 text-sm font-semibold text-haze">{t("app.journal.paid_waiting")}</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0 lg:grid lg:grid-cols-2 lg:gap-4">
            {waiting.map((w) => (
              <li key={w.id}>
                <a href={w.status === "picking" ? `/ask/${w.id}/pick` : `/ask/${w.id}`} className="panel flex h-full items-center gap-3.5 border-accent/40 p-3.5 text-moon no-underline">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-xs text-muted">{w.kind === "reader" ? t("app.journal.reader_reading") : t("app.journal.ai_reading")} · {w.service === "oracle" ? t(w.spread === "one" ? "app.journal.oracle_one" : "app.journal.oracle_three") : w.spread === "one" ? t("app.journal.one") : t("app.journal.three")}</span>
                    <span className="truncate font-display text-xl leading-tight">{w.question || t("app.paid.general")}</span>
                  </div>
                  <Badge kind={badgeOf(w.status)} t={t} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {items.length === 0 ? (
        <p className="m-0 text-haze">{t("app.journal.empty_before")} <a href="/today">{t("app.journal.empty_link")}</a> {t("app.journal.empty_after")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 lg:grid lg:grid-cols-2 lg:gap-4">
          {items.map((it) => (
            "ziwei" in it ? (
              <li key={it.id}>
                <ZiweiRow it={it} t={t} />
              </li>
            ) : (
            <li key={it.id}>
              <a href={it.own && !it.paid ? `/own/${it.id}` : it.paid ? `/ask/${it.paid.id}` : it.season ? `/season/${it.id}` : `/reading/${it.id}`} className="panel flex h-full items-center gap-3.5 p-3.5 text-moon no-underline">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xs text-muted">{formatDate(it.localDay, "UTC", t.locale)} · {it.own ? `${t("app.journal.own_reading")} · ` : ""}{it.own?.aiCount || it.season?.aiCount ? `${t("app.journal.ai_reading")} · ` : ""}{it.paid ? `${it.paid.kind === "reader" ? t("app.journal.reader_reading") : t("app.journal.ai_reading")} · ` : ""}{spreadLabel(it, t)}{it.private ? t("app.journal.private_suffix") : ""}{deckOf(it) ? ` · ${t(deckOf(it)!)}` : ""}</span>
                  <span className="truncate font-display text-xl leading-tight">{it.paid ? it.paid.question || t("app.paid.general") : it.own?.question ?? drawnNames(it, t)}</span>
                  {it.guidance && (it.guidance.card || it.guidance.typed) ? (
                    <span data-testid="guidance-chip" className="self-start rounded-full border border-gold/45 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.04em] text-gold">
                      {it.guidance.card && it.guidance.then
                        ? t("app.guidance.chip_both", { theme: oracleName(it.guidance.card, t.locale), advice: oracleName(it.guidance.then, t.locale) })
                        : t("app.guidance.chip", { role: t(it.guidance.role === "theme" || it.guidance.role === "both" ? "app.guidance.theme" : "app.guidance.advice"), name: it.guidance.card ? oracleName(it.guidance.card, t.locale) : it.guidance.typed! })}
                    </span>
                  ) : null}
                  {it.note ? <span className="truncate text-xs text-haze">{t("app.journal.note_prefix", { note: it.note })}</span> : null}
                </div>
                {it.paid ? <Badge kind={badgeOf(it.paid.status)} t={t} /> : null}
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#7E8BA3" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </a>
            </li>
            )
          ))}
        </ul>
      )}
      {nextCursor ? <a className="btn-ghost max-lg:w-full" href={`/journal?${new URLSearchParams({ ...(filter === "all" ? {} : { filter }), cursor: nextCursor })}`}>{t("app.journal.older")}</a> : null}
    </div>
  );
}
