import { CardFace } from "@astro/ui";
import { formatMoney } from "@astro/app-core/paid/money";
import type { AskOptions } from "@astro/app-core/paid/checkout";
import type { SeasonDrawView } from "@astro/app-core/seasons";
import { formatDate } from "@astro/copy/dates";
import { useState } from "react";
import { useParams } from "react-router";
import { isMarseille } from "@astro/cards";
import { DeckTag } from "@/components/DeckTag";
import { FlipCard } from "@/components/draw/FlipCard";
import { deckFace } from "@/lib/deck";
import { DeleteReading } from "@/components/journal/DeleteReading";
import { ReadingNotes } from "@/components/journal/ReadingNotes";
import { ShareButton } from "@/components/share/ShareButton";
import { sharePositions } from "@/lib/share/input";
import { describe } from "@/lib/draw/describe";
import { SpreadNotes } from "../reading/SpreadNotes";
import { CardDetails } from "../reading/CardDetails";
import { kindOf, positionLine, positionName, positionsOf, seasonName } from "@/lib/season";
import { Failed, Loading, useData } from "../data";
import { useMarseille } from "../marseille";
import { useMeaning } from "../meaning";
import { GuidanceBlock, guidanceAt, shareGuidance } from "../guidance/GuidanceBlock";
import { useOracle } from "../oracle";
import { go } from "../nav";
import { useSession, useTitle } from "../session";

export type SeasonData = SeasonDrawView & { options: AskOptions };

/** A drawn seasonal spread (mockups S2 and S3): each card with its position, its meaning and the position's line. */
export default function SeasonReadingPage() {
  const { id = "" } = useParams();
  const { t } = useSession();
  useTitle(t("app.season.meta"));
  const [privateNow, setPrivateNow] = useState<boolean | null>(null);
  const { data, error } = useData<SeasonData>(`/api/season/${encodeURIComponent(id)}`);
  // An Astro Marseille spread waits for its line art and meanings (their own files) before it shows.
  const marseilleDeck = data ? isMarseille(data.reading.deck) : false;
  const marseille = useMarseille(marseilleDeck);
  const meaningOf = useMeaning(data?.reading.deck);
  const g = data?.reading.guidance ?? null;
  const oracle = useOracle(Boolean(g && g.source === "sealed" && g.picked));
  if (error) return <Failed error={error} />;
  if (!data || (marseilleDeck && !marseille) || (g && g.source === "sealed" && g.picked && !oracle)) return <Loading />;
  // The guidance card before the positions as the Theme, after them as the Advice (spec 2026-12-09 §6.3).
  const guidanceBlock = (role: "theme" | "advice") => (guidanceAt(g, role) ? <GuidanceBlock guidance={guidanceAt(g, role)!} pair={role === "advice" && g?.then ? g : undefined} sessionId={data.reading.sessionId} oracle={oracle} t={t} /> : null);
  const { reading, note, aiReadings, options } = data;
  if (reading.status !== "complete") {
    go(`/season/draw/${encodeURIComponent(reading.season ?? "")}`, { replace: true });
    return <Loading />;
  }
  const kind = kindOf(reading.season);
  const positions = positionsOf(kind);
  const names = positions.map((p) => positionName(p, t));
  const cards = (reading.decks[0]?.cards ?? []).map((c) => describe(c.cardId, c.orientation, t, meaningOf));
  const price = options.prices.three; // a seasonal spread costs as Three pairs
  const inUse = aiReadings.some((r) => r.status !== "expired" && r.status !== "refunded");
  const date = formatDate(reading.localDay, "UTC", t.locale);

  return (
    <article data-page className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-10">
      <header className="flex flex-col gap-2 lg:col-span-2">
        <p className="eyebrow">{t("app.season.eyebrow_date", { date })}</p>
        <h1 className="m-0 font-display text-[clamp(2rem,7vw,3rem)] font-medium leading-tight">{seasonName(kind, t)}</h1>
      </header>

      <div className="flex flex-col gap-6">
        <ol className={`m-0 grid list-none gap-3 p-0 ${positions.length === 4 ? "grid-cols-4" : "grid-cols-3"} lg:max-w-[560px]`}>
          {cards.map((c, i) => (
            <li key={i} className="flex flex-col items-center gap-1.5 text-center">
              <span className="eyebrow min-h-[2.5em] leading-tight">{names[i]}</span>
              <FlipCard width={76} height={128} delay={i * 140}><CardFace locale={t.locale} id={c.card.id} size="sm" reversed={c.reversed} className="!h-full !w-full" deck={deckFace(t, reading.deck, c.card.id, marseille?.art)} /></FlipCard>
              <span className="font-display text-sm leading-tight">{c.card.name}</span>
              {c.reversed ? <span className="card-reversed">{t("app.card.reversed")}</span> : null}
            </li>
          ))}
        </ol>
        <DeckTag deck={reading.deck} />
        <SpreadNotes cards={cards.map((c) => ({ cardId: c.card.id, reversed: c.reversed }))} mixed t={t} />
        {guidanceBlock("theme")}

        {cards.map((c, i) => {
          const pos = positions[i];
          if (!pos) return null;
          return (
            <section key={pos} aria-labelledby={`s-${pos}`} className="panel flex flex-col gap-2 p-5">
              <span className="eyebrow">{names[i]}</span>
              <h2 id={`s-${pos}`} className="m-0 font-display text-2xl font-medium leading-tight">{c.title}</h2>
              <p className="m-0 text-accent">{positionLine(pos, t)}</p>
              <p data-testid="meaning-summary" className="m-0 leading-relaxed">{c.side.summary}</p>
              {c.side.body.map((p, k) => <p key={k} className="m-0 text-sm leading-relaxed text-haze">{p}</p>)}
              <CardDetails cardId={c.card.id} t={t} marseille={marseilleDeck} />
            </section>
          );
        })}
        {guidanceBlock("advice")}
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-8">
        {price !== null ? (
          <section aria-labelledby="season-ai" className="flex flex-col gap-2.5 rounded-[18px] border border-accent bg-ink p-4">
            <h2 id="season-ai" className="m-0 text-base font-semibold">{t("app.season.ai_title")}</h2>
            <p className="m-0 text-sm leading-relaxed text-haze">{t("app.season.ai_text")}</p>
            {options.state === "open" ? (
              <a className="btn-primary" href={`/season/${reading.sessionId}/ask`}>{t("app.season.ai_button", { price: formatMoney(price, options.currency) })}</a>
            ) : (
              <p className="m-0 text-sm text-moon">{options.state === "limit" ? t("app.own.ai_limit", { n: String(options.limit) }) : t("app.ask.paused_text")}</p>
            )}
          </section>
        ) : null}

        {aiReadings.length ? (
          <section aria-labelledby="season-list" className="flex flex-col gap-2">
            <h2 id="season-list" className="m-0 text-sm font-semibold text-haze">{t("app.season.ai_list")}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {aiReadings.map((r) => (
                <li key={r.id}>
                  <a href={`/ask/${r.id}`} className="panel flex flex-col gap-0.5 p-3 text-moon no-underline">
                    <span className="truncate font-display text-lg leading-tight">{r.question || t("app.paid.general")}</span>
                    <span className="text-xs text-muted">{t("app.journal.ai_reading")} · {formatDate(r.createdAt, "UTC", t.locale)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {(privateNow ?? reading.private) ? null : (
          <ShareButton
            day={reading.localDay}
            hasQuestion={false}
            hasLines={false}
            input={{ label: seasonName(kind, t), date, positions: sharePositions(reading, names, t.locale), question: null, lines: [], verified: true, guidance: shareGuidance(reading.guidance, t), host: window.location.host, copy: { invite: t("app.share.invite"), fair: t("app.share.fair") } }}
          />
        )}
        <ReadingNotes sessionId={reading.sessionId} note={note} isPrivate={reading.private} onPrivateChange={setPrivateNow} />
      </div>

      <footer className="flex flex-col gap-4 lg:col-span-2">
        <a href={`/reading/${reading.sessionId}/verify?from=/season/${encodeURIComponent(id)}`}>{t("app.reading.verify_link")}</a>
        {inUse ? null : <DeleteReading sessionId={reading.sessionId} confirmText={t("app.season.delete_confirm")} onDeleted={() => go("/journal", { replace: true })} />}
        <p className="m-0 text-xs text-muted">{t("app.reading.disclaimer")}</p>
      </footer>
    </article>
  );
}
