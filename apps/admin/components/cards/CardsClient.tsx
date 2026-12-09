"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormError } from "../FormError";
import { Excerpt, firstMatch, type Match } from "../text/find";
import { StepUpDialog } from "../StepUpDialog";
import { changes, checkText, textError } from "../text/shared";
import { HistoryPanel, LivePanel, type Live, type Version } from "../text/VersionPanels";
import { postJson } from "@/lib/client";

export interface CardRow {
  id: string;
  /** In the shown language. */
  name: string;
  english: string;
  chinese: string;
  numeral: string;
  group: string;
  draft: boolean;
}
export interface Field {
  key: string;
  field: string;
  label: string;
  max: number;
  default: string;
  draft: string | null;
  live: string | null;
  /** In Chinese: the English meaning beside it. */
  english?: string;
}

type Locale = "en" | "zh";
type Deck = "astro" | "astro_marseille" | "astro_oracle";

interface Props {
  locale: Locale;
  deck: Deck;
  cards: CardRow[];
  group: string;
  card: { id: string; name: string; numeral: string };
  fields: Field[];
  pending: { key: string; title: string }[];
  live: Live | null;
  history: Version[];
  canEdit: boolean;
}

// Astro Oracle (guidance card) groups its 52 cards by set.
const ORACLE_GROUPS = [
  { id: "suns", label: "Suns" },
  { id: "moons", label: "Moons" },
  { id: "stars", label: "Stars" },
  { id: "orbits", label: "Orbits" }
];

const GROUPS = [
  { id: "majors", label: "Majors" },
  { id: "wands", label: "Wands" },
  { id: "cups", label: "Cups" },
  { id: "swords", label: "Swords" },
  { id: "pentacles", label: "Pentacles" }
];

/** How each field is named in the editor ("Default summary" / "Your summary"). */
const NOUN: Record<string, string> = {
  "upright.summary": "summary",
  "upright.body": "meaning",
  "reversed.summary": "summary",
  "reversed.body": "meaning",
  as_theme: "text as the theme",
  as_clarifier: "text as the clarifier",
  "positions.past": "text in the past position",
  "positions.present": "text in the present position",
  "positions.future": "text in the future position",
  keywords: "keywords",
  message: "message",
  as_advice: "text as the advice"
};

const current = (f: Field) => f.draft ?? f.live ?? f.default;
const cardTitle = (c: { numeral: string; name: string }) => (c.numeral ? `${c.numeral} · ${c.name}` : c.name);
const deckQuery = (deck: Deck) => (deck === "astro" ? "" : `&deck=${deck}`);
const cardHref = (id: string, group: string, locale: Locale, deck: Deck) => `/cards?card=${id}&group=${group}${deckQuery(deck)}${locale === "zh" ? "&lang=zh" : ""}`;
const DECKS: { id: Deck; label: string }[] = [
  { id: "astro", label: "Astro" },
  { id: "astro_marseille", label: "Astro Marseille" },
  { id: "astro_oracle", label: "Astro Oracle" }
];

type Meanings = Record<string, string[]>;
const meaningsText: Partial<Record<Deck, Promise<Record<Locale, Meanings>>>> = {};
/**
 * Every card's built-in meanings in both languages, for searching inside them. Loaded in the browser on the first
 * search, as static files: no request reaches the portal's Worker.
 */
function loadMeanings(deck: Deck): Promise<Record<Locale, Meanings>> {
  if (deck === "astro_oracle") {
    meaningsText[deck] ??= Promise.all([import("@astro/meanings/oracle"), import("@astro/meanings/oracle/zh")]).then(([en, zh]) => {
      const texts = (m: { keywords: readonly string[]; message: string; asTheme: string; asAdvice: string }) => [...m.keywords, m.message, m.asTheme, m.asAdvice];
      return { en: Object.fromEntries(en.oracleMeanings.map((m) => [m.cardId, texts(m)])), zh: Object.fromEntries(zh.oracleZhMeanings.map((m) => [m.cardId, texts(m)])) };
    });
    return meaningsText[deck]!;
  }
  const sources = deck === "astro_marseille" ? Promise.all([import("@astro/meanings/marseille"), import("@astro/meanings/marseille/zh")]).then(([en, zh]) => [en.marseilleMeanings, zh.marseilleZhMeanings] as const) : Promise.all([import("@astro/meanings"), import("@astro/meanings/zh")]).then(([en, zh]) => [en.allMeanings, zh.zhMeanings] as const);
  meaningsText[deck] ??= sources.then(([en, zh]) => {
    const texts = (m: { upright: { summary: string; body: string[] }; reversed: { summary: string; body: string[] }; asTheme?: string; asClarifier?: string; positions: Record<string, string> }) =>
      [m.upright.summary, ...m.upright.body, m.reversed.summary, ...m.reversed.body, m.asTheme ?? "", m.asClarifier ?? "", ...Object.values(m.positions)];
    return { en: Object.fromEntries(en.map((m) => [m.cardId, texts(m)])), zh: Object.fromEntries(zh.map((m) => [m.cardId, texts(m)])) };
  });
  return meaningsText[deck]!;
}

export function CardsClient({ locale, deck, cards, group, card, fields, pending, live, history, canEdit }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, current(f)])));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const q = query.trim();
  const [meanings, setMeanings] = useState<Record<Locale, Meanings> | null>(null);
  useEffect(() => {
    if (q && !meanings) void loadMeanings(deck).then(setMeanings, () => undefined);
  }, [q, meanings, deck]);
  // By name in either language, else inside the meanings (this language first, then English).
  const found: { card: CardRow; match: Match | null }[] = q
    ? cards.flatMap((c): { card: CardRow; match: Match | null }[] => {
        const byName = firstMatch([c.name, c.english, c.chinese, c.id], q);
        if (byName) return [{ card: c, match: null }];
        const inText = meanings ? firstMatch([...(meanings[locale][c.id] ?? []), ...(locale === "zh" ? (meanings.en[c.id] ?? []) : [])], q) : null;
        return inText ? [{ card: c, match: inText }] : [];
      })
    : cards.filter((c) => c.group === group).map((c) => ({ card: c, match: null }));
  const edited = fields.filter((f) => values[f.key] !== current(f));
  const invalid = edited.find((f) => {
    const v = values[f.key] ?? "";
    return v.trim() !== "" && v !== f.default && !checkText(v, f.max, [], f.default.includes("\n")).ok;
  });

  async function save() {
    setBusy(true);
    setNotice(null);
    setError(null);
    for (const f of edited) {
      const v = values[f.key] ?? "";
      // An empty field, or the default typed back in, means "use the default".
      const res = v.trim() === "" || v === f.default ? await postJson("/api/text/draft", { key: f.key, useDefault: true, locale }) : await postJson("/api/text/draft", { key: f.key, value: v, locale });
      if (!res.ok) {
        setBusy(false);
        return setError(`${f.label}: ${textError(res)}`);
      }
    }
    setBusy(false);
    setNotice("Draft saved. Publish when you're ready.");
    router.refresh();
  }

  async function publish(code: string): Promise<string | null> {
    const res = await postJson<{ version: number }>("/api/text/publish", { kind: "meanings", note: "", code, locale });
    if (res.data.error?.startsWith("step_up_")) return res.data.error;
    setPublishing(false);
    if (!res.ok) setError(textError(res));
    else setNotice(`Published version ${res.data.version}. The app shows it within a minute.`);
    router.refresh();
    return null;
  }

  const sections = deck === "astro_oracle"
    ? [
        { id: "upright", title: card.name, keys: ["keywords", "message"] },
        { id: "spread", title: "As a guidance card", keys: ["as_theme", "as_advice"] }
      ]
    : [
        { id: "upright", title: `${card.name} · upright`, keys: ["upright.summary", "upright.body"] },
        { id: "reversed", title: `${card.name} · reversed`, keys: ["reversed.summary", "reversed.body"] },
        { id: "spread", title: "In a three-card spread", keys: ["as_theme", "as_clarifier", "positions.past", "positions.present", "positions.future"] }
      ];

  return (
    <div className="flex flex-col gap-5">
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className="btn" disabled={busy || edited.length === 0 || Boolean(invalid)} onClick={save}>Save draft</button>
          <button type="button" className="btn btn-primary" disabled={busy || pending.length === 0} onClick={() => { setError(null); setPublishing(true); }}>
            {pending.length ? `Publish ${changes(pending.length)}` : "Nothing to publish"}
          </button>
          {notice ? <p role="status" className="m-0 text-sm text-ok">{notice}</p> : null}
          <FormError message={error ?? (invalid ? `${invalid.label}: check the length, and use plain text (line breaks only in the meanings).` : null)} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-start gap-5">
        <section className="panel flex max-w-[280px] flex-[1_1_240px] flex-col gap-3 p-4" aria-label="Cards">
          <div className="flex flex-col gap-1">
            <label className="field">
              Find a card or a line
              <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-describedby="card-find-hint" />
            </label>
            <span id="card-find-hint" className="text-xs text-muted">A name or words from a meaning, in English or 中文.</span>
          </div>
          <nav aria-label="Deck" className="flex flex-wrap gap-1.5">
            {DECKS.map((d) => (
              <Link prefetch={false}
                key={d.id}
                href={`/cards?${d.id === "astro" ? "" : `deck=${d.id}`}${locale === "zh" ? `${d.id === "astro" ? "" : "&"}lang=zh` : ""}`}
                aria-current={d.id === deck ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 text-[13px] no-underline ${d.id === deck ? "border-nebula bg-nebula text-moon" : "border-accent/25 text-haze"}`}
              >
                {d.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Card groups" className="flex flex-wrap gap-1.5">
            {(deck === "astro_oracle" ? ORACLE_GROUPS : GROUPS).map((g) => (
              <Link prefetch={false}
                key={g.id}
                href={`/cards?group=${g.id}${deckQuery(deck)}${locale === "zh" ? "&lang=zh" : ""}`}
                aria-current={g.id === group && !q ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 text-[13px] no-underline ${g.id === group && !q ? "border-nebula bg-nebula text-moon" : "border-accent/25 text-haze"}`}
              >
                {g.label}
              </Link>
            ))}
          </nav>
          <ul className="m-0 flex max-h-[60vh] list-none flex-col gap-0.5 overflow-y-auto p-0" aria-live="polite">
            {q && found.length === 0 ? <li className="px-1 text-[13px] text-muted">{meanings ? "Nothing matches." : "Looking…"}</li> : null}
            {found.map(({ card: c, match }) => (
              <li key={c.id}>
                <Link prefetch={false}
                  href={cardHref(c.id, c.group, locale, deck)}
                  aria-current={c.id === card.id ? "true" : undefined}
                  className={`flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3 py-1.5 text-sm no-underline ${c.id === card.id ? "bg-nebula text-moon" : "text-haze"}`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span>{cardTitle(c)}</span>
                    {match ? <Excerpt match={match} /> : null}
                  </span>
                  {c.draft ? <span className="text-[11px] text-accent">Draft</span> : null}
                </Link>
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs leading-normal text-muted">{cards.length} cards · {changes(pending.length)} waiting to publish</p>
        </section>

        <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-5">
          {sections.map((s) => {
            const list = s.keys.map((k) => fields.find((f) => f.field === k)).filter((f): f is Field => Boolean(f));
            return (
              <section key={s.id} className="panel flex flex-col gap-3.5 p-5" aria-labelledby={`sec-${s.id}`}>
                <h2 id={`sec-${s.id}`} className={s.id === "spread" ? "m-0 text-base font-semibold" : "serif m-0 text-[28px] font-semibold"}>{s.title}</h2>
                {list.map((f) => {
                  const noun = NOUN[f.field] ?? f.label;
                  const v = values[f.key] ?? "";
                  const long = f.max > 500;
                  return (
                    <div key={f.key} className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
                      {f.english !== undefined ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="label">English {noun}</span>
                          <p lang="en" className="m-0 whitespace-pre-wrap rounded-[10px] bg-deep px-3.5 py-3 text-sm leading-relaxed text-muted">{f.english}</p>
                        </div>
                      ) : null}
                      <div className="flex flex-col gap-1.5">
                        <span className="label">Default {noun}</span>
                        <p className="m-0 whitespace-pre-wrap rounded-[10px] bg-deep px-3.5 py-3 text-sm leading-relaxed text-muted">{f.default}</p>
                      </div>
                      {canEdit ? (
                        <label className="field">
                          Your {noun}
                          <textarea className="input resize-y text-sm leading-relaxed" rows={long ? 8 : 2} value={v} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                          <span className={`text-xs ${v.length > f.max ? "text-[#F0A0A0]" : "text-muted"}`}>{v.length} of {f.max} characters{v === f.default ? " · same as the default" : ""}</span>
                        </label>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          <span className="label">In use</span>
                          <p className="m-0 whitespace-pre-wrap rounded-[10px] bg-deep px-3.5 py-3 text-sm leading-relaxed text-haze">{f.live ?? "Using the default"}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>

        <aside className="flex max-w-[300px] flex-[1_1_260px] flex-col gap-5">
          <section className="panel flex flex-col gap-3 p-5" aria-labelledby="ready-h">
            <h2 id="ready-h" className="m-0 text-base font-semibold">Ready to publish</h2>
            {pending.length ? (
              <ul className="m-0 pl-[18px] text-sm leading-[1.8] text-haze">{pending.map((p) => <li key={p.key}>{p.title}</li>)}</ul>
            ) : (
              <p className="m-0 text-sm text-muted">No changes waiting.</p>
            )}
            <p className="m-0 text-[13px] leading-relaxed text-muted">
              {canEdit ? "Card meanings are read live by the app, so a publish shows within a minute. Publishing asks for your authenticator code." : "Only the owner can change and publish card meanings."}
            </p>
          </section>
          <LivePanel live={live} />
          <HistoryPanel versions={history} liveId={live?.id ?? null} canRestore={canEdit} />
        </aside>
      </div>

      {canEdit ? (
        <StepUpDialog open={publishing} description={`Publish ${changes(pending.length)} to card meanings? The app shows them within a minute.`} confirmLabel="Publish" onConfirm={publish} onCancel={() => setPublishing(false)} />
      ) : null}
    </div>
  );
}
