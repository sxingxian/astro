import { CardFace } from "@astro/ui";
import { formatMoney } from "@astro/app-core/paid/money";
import type { AskOptions } from "@astro/app-core/paid/checkout";
import type { Reading } from "@astro/app-core/draw/service";
import { formatDate } from "@astro/copy/dates";
import { pairText } from "@astro/meanings";
import { useState } from "react";
import { useParams } from "react-router";
import { ReadingNotes } from "@/components/journal/ReadingNotes";
import { ShareButton } from "@/components/share/ShareButton";
import { sharePositions } from "@/lib/share/input";
import { DeckTag } from "@/components/DeckTag";
import { deckFace } from "@/lib/deck";
import { postJson } from "@/lib/client";
import { describe } from "@/lib/draw/describe";
import { Failed, Loading, useData } from "../data";
import { isMarseille } from "@astro/cards";
import { useMarseille } from "../marseille";
import { useMeaning } from "../meaning";
import { GuidanceBlock, shareGuidance } from "../guidance/GuidanceBlock";
import { useOracle } from "../oracle";
import { go } from "../nav";
import { useSession, useTitle } from "../session";

export type OwnDrawData = { reading: Reading; oracleCards?: { cardName: string; message: string | null }[]; question: string | null; note: string | null; aiReadings: { id: string; status: string; question: string; createdAt: string }[]; options: AskOptions };

const POSITIONS = ["past", "present", "future"] as const;
const LABEL = { past: "app.draw.past", present: "app.draw.present", future: "app.draw.future" } as const;
/** Paid readings that no longer hold the draw: matches deleteOwnDraw's rule. */
const done = (status: string) => status === "expired" || status === "refunded";

/** U2: a draw logged from your own deck (mockup "P5 · Your logged draw"). */
export default function OwnDrawPage() {
  const { id = "" } = useParams();
  const { t } = useSession();
  useTitle(t("app.own.label"));
  const { data, error } = useData<OwnDrawData>(`/api/own/${encodeURIComponent(id)}`);
  // A logged Medieval Feathers draw reads with Astro Marseille's meanings (spec §8.4), loaded before the page shows.
  const marseilleDeck = data ? isMarseille(data.reading.deck) : false;
  const marseille = useMarseille(marseilleDeck);
  const meaningOf = useMeaning(data?.reading.deck);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [privateNow, setPrivateNow] = useState<boolean | null>(null);
  const g = data?.reading.guidance ?? null;
  const oracle = useOracle(Boolean(g && g.source === "sealed" && g.picked));
  if (error) return <Failed error={error} />;
  if (!data || (marseilleDeck && !marseille) || (g && g.source === "sealed" && g.picked && !oracle)) return <Loading />;
  // The guidance card logged with this draw (spec 2026-12-09 §6.5): before the meanings as the Theme, after as the Advice.
  const guidanceBlock = (role: "theme" | "advice") => (g && (g.role ?? "advice") === role ? <GuidanceBlock guidance={g} sessionId={data.reading.sessionId} oracle={oracle} t={t} /> : null);
  const { reading, question, note, aiReadings, options } = data;
  const inUse = aiReadings.some((r) => !done(r.status));
  // A log of the person's own oracle deck (spec 2026-12-20 §8): typed cards and their words, no meanings from Astro.
  const oracleOwn = reading.spread === "oracle_own";
  const typedCards = data.oracleCards ?? [];
  // An own oracle deck's AI reading costs as one card (1 card) or three (2–3, spec 2026-12-20 §8); a seasonal spread as Three pairs.
  const price = options.prices[oracleOwn ? (typedCards.length > 1 ? "three" : "one") : reading.spread === "one" ? "one" : "three"];

  const drawn = reading.spread === "one"
    ? [reading.decks[0]?.cards[0]].filter((c) => c !== undefined)
    : POSITIONS.flatMap((_, i) => [reading.decks.find((d) => d.stage === "majors")?.cards[i], reading.decks.find((d) => d.stage === "minors")?.cards[i]]).filter((c) => c !== undefined);
  const texts = drawn.map((c) => describe(c.cardId, c.orientation, t, meaningOf));
  const heading = question ?? (oracleOwn ? typedCards.map((c) => c.cardName).join(" · ") : reading.spread === "one" ? texts[0]?.title ?? "" : t("app.reading.three_title"));

  const shareLines = reading.spread === "one"
    ? texts.slice(0, 1).map((x) => x.side.summary)
    : POSITIONS.flatMap((pos, i) => {
        const m = texts[i * 2];
        const c = texts[i * 2 + 1];
        return m && c ? [pairText({ meaning: m.meaning, name: m.card.name, reversed: m.reversed }, { meaning: c.meaning, name: c.card.name, reversed: c.reversed }, pos, t.locale).theme] : [];
      });

  async function remove() {
    setBusy(true);
    const res = await postJson(`/api/own/${encodeURIComponent(id)}/delete`, {});
    setBusy(false);
    if (res.ok) return go("/journal", { replace: true });
    setConfirming(false);
    setFailed(t(res.status === 409 ? "app.own.in_use" : "app.common.went_wrong"));
  }

  const cardTile = (i: number) => {
    const c = texts[i];
    if (!c) return null;
    return (
      <div key={i} className="flex flex-col items-center gap-1.5">
        <CardFace locale={t.locale} id={c.card.id} size="sm" reversed={c.reversed} label={reading.spread === "three" && i % 2 ? t("app.card.clarifier") : undefined} deck={deckFace(t, reading.deck, c.card.id)} />
        <span className="text-center font-display text-sm leading-tight">{c.card.name}</span>
        {c.reversed ? <span className="card-reversed">{t("app.card.reversed")}</span> : null}
      </div>
    );
  };

  return (
    <article data-page className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-10 lg:gap-y-6">
      <header className="flex flex-col gap-2 lg:col-span-2">
        <span className="inline-flex min-h-[26px] items-center gap-1.5 self-start rounded-full border border-accent/35 px-2.5 text-xs text-accent">
          <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
          {t(oracleOwn ? "app.own.oracle_label" : "app.own.label")} · {formatDate(reading.localDay, "UTC", t.locale)}
        </span>
        <h1 className="m-0 font-display text-[clamp(1.625rem,6vw,2.5rem)] font-medium leading-tight">{heading}</h1>
      </header>

      <div className="flex flex-col gap-5">
        {oracleOwn ? (
          <ol data-testid="own-oracle-cards" className="m-0 flex list-none flex-col gap-2.5 p-0">
            {typedCards.map((c, i) => (
              <li key={i} className="panel flex items-start gap-3.5 p-4">
                <span aria-hidden="true" className="oracle-back flex h-[58px] w-[38px] flex-none items-center justify-center rounded-md font-mono text-[11px] text-gold">{i + 1}</span>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-display text-xl leading-tight">{c.cardName}</span>
                  {c.message ? <p className="m-0 text-sm leading-relaxed text-haze"><span className="font-mono text-[11px] uppercase tracking-[0.06em] text-gold">{t("app.own.oracle_your_words")} · </span>{c.message}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        ) : reading.spread === "one" ? (
          <div className="flex">{cardTile(0)}</div>
        ) : (
          <div className="grid grid-cols-3 gap-x-2 gap-y-3 lg:max-w-[520px]">
            {POSITIONS.map((p) => <span key={p} className="eyebrow text-center">{t(LABEL[p])}</span>)}
            {[0, 2, 4, 1, 3, 5].map(cardTile)}
          </div>
        )}
        <DeckTag deck={reading.deck} />

        {(privateNow ?? reading.private) ? null : <ShareButton
          day={reading.localDay}
          hasQuestion={question !== null}
          hasLines={shareLines.length > 0}
          input={{ label: t(oracleOwn ? "app.own.oracle_label" : reading.deck === "medieval_feathers" ? "app.deck.share" : "app.share.label_own"), date: formatDate(reading.localDay, "UTC", t.locale), positions: oracleOwn ? typedCards.map((c) => ({ name: null, cards: [{ name: c.cardName, reversed: false, dark: true }] })) : sharePositions(reading, [t("app.draw.past"), t("app.draw.present"), t("app.draw.future")], t.locale), question, lines: shareLines, verified: false, guidance: shareGuidance(reading.guidance, t), host: window.location.host, copy: { invite: t("app.share.invite"), fair: t("app.share.fair") } }}
        />}

        {oracleOwn ? null : <h2 className="m-0 mt-1 font-display text-2xl font-medium">{t("app.own.meanings")}</h2>}
        {guidanceBlock("theme")}
        {oracleOwn ? null : reading.spread === "one" && texts[0] ? (
          <section className="panel flex flex-col gap-2 p-4">
            <p data-testid="meaning-summary" className="m-0 font-display text-xl leading-snug">{texts[0].side.summary}</p>
            {texts[0].side.body.map((p, k) => <p key={k} className="m-0 text-sm leading-relaxed text-haze">{p}</p>)}
          </section>
        ) : (
          POSITIONS.map((pos, i) => {
            const m = texts[i * 2];
            const c = texts[i * 2 + 1];
            if (!m || !c) return null;
            const text = pairText({ meaning: m.meaning, name: m.card.name, reversed: m.reversed }, { meaning: c.meaning, name: c.card.name, reversed: c.reversed }, pos, t.locale);
            return (
              <section key={pos} aria-labelledby={`own-${pos}`} className="panel flex flex-col gap-1.5 p-4">
                <span className="eyebrow">{t(LABEL[pos])}</span>
                <h3 id={`own-${pos}`} className="m-0 font-display text-xl font-medium">{m.title} <span className="text-muted">{t("app.reading.with")}</span> {c.title}</h3>
                <p data-testid="meaning-summary" className="m-0 text-sm leading-relaxed">{text.theme}</p>
                <p className="m-0 text-sm leading-relaxed text-haze">{text.clarifier}</p>
              </section>
            );
          })
        )}
        {guidanceBlock("advice")}
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-8">
        {price !== null ? (
          <section aria-labelledby="own-ai" className="flex flex-col gap-2.5 rounded-[18px] border border-accent bg-ink p-4">
            <h2 id="own-ai" className="m-0 text-base font-semibold">{t("app.own.ask_title")}</h2>
            <p className="m-0 text-sm leading-relaxed text-haze">{t("app.own.ask_body", { price: formatMoney(price, options.currency) })}</p>
            {options.state === "open" ? (
              <a className="btn-primary" href={`/own/${reading.sessionId}/ask`}>{t("app.own.ask_button", { price: formatMoney(price, options.currency) })}</a>
            ) : (
              <p className="m-0 text-sm text-moon">{options.state === "limit" ? t("app.own.ai_limit", { n: String(options.limit) }) : t("app.ask.paused_text")}</p>
            )}
          </section>
        ) : null}

        {aiReadings.length ? (
          <section aria-labelledby="own-list" className="flex flex-col gap-2">
            <h2 id="own-list" className="m-0 text-sm font-semibold text-haze">{t("app.own.ai_list")}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {aiReadings.map((r) => (
                <li key={r.id}>
                  <a href={r.status === "picking" ? `/ask/${r.id}/pick` : `/ask/${r.id}`} className="panel flex flex-col gap-0.5 p-3 text-moon no-underline">
                    <span className="truncate font-display text-lg leading-tight">{r.question || t("app.paid.general")}</span>
                    <span className="text-xs text-muted">{t("app.journal.ai_reading")} · {formatDate(r.createdAt, "UTC", t.locale)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <ReadingNotes sessionId={reading.sessionId} note={note} isPrivate={reading.private} onPrivateChange={setPrivateNow} />
      </div>

      <footer className="flex flex-col gap-3 lg:col-span-2">
        <p className="m-0 text-xs text-muted">{t("app.own.cant_check")}</p>
        {failed ? <p role="alert" className="m-0 text-sm text-error">{failed}</p> : null}
        {inUse ? (
          <p className="m-0 text-xs text-muted">{t("app.own.in_use")}</p>
        ) : confirming ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-error/40 p-4 lg:max-w-md">
            <p className="m-0 text-sm">{t("app.own.delete_confirm")}</p>
            <div className="flex gap-3">
              <button type="button" className="btn-primary flex-1 bg-error" disabled={busy} onClick={remove}>{t("app.own.delete_yes")}</button>
              <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>{t("app.account.cancel")}</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn-ghost self-start border-error/60 text-error" onClick={() => setConfirming(true)}>{t("app.own.delete")}</button>
        )}
        <p className="m-0 text-xs text-muted">{t("app.reading.disclaimer")}</p>
      </footer>
    </article>
  );
}
