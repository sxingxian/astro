import { cardName, isOracleCard, oracleName } from "@astro/cards";
import { useParams } from "react-router";
import { VerifyCheck } from "@/components/draw/VerifyCheck";
import type { Reading } from "@astro/app-core/draw/service";
import { Failed, Loading, useData } from "../data";
import { go } from "../nav";
import { DeckTag } from "@/components/DeckTag";
import { useSession, useTitle } from "../session";

// Ported from apps/app/app/reading/[id]/verify/page.tsx (same markup); data from GET /api/reading/:id.
const TITLE = { single: "app.verify.deck_single", majors: "app.verify.deck_majors", minors: "app.verify.deck_minors", oracle: "app.oracle.verify_title" } as const;

export default function VerifyPage() {
  const { id = "" } = useParams();
  const { t } = useSession();
  useTitle(t("app.verify.meta"));
  const { data, error } = useData<{ reading: Reading; drawnBy?: { name: string | null; ownDeck: boolean } | null }>(`/api/reading/${encodeURIComponent(id)}`);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { reading } = data;
  if (reading.kind === "own") {
    go(`/own/${reading.sessionId}`, { replace: true }); // a physical shuffle can't be checked
    return <Loading />;
  }
  if (!reading.reveal) {
    go(`/reading/${id}`, { replace: true });
    return <Loading />;
  }
  const reveal = reading.reveal;
  const drawnBy = data.drawnBy ?? null;
  const name = drawnBy?.name ?? t("app.paid.reader_fallback");
  const marseille = reading.deck === "astro_marseille";
  // The deck from the reading, the count from the shuffled order itself: "Astro Marseille · 80 cards".
  const count = reveal.reduce((n, r) => n + r.order.length, 0);

  return (
      <div data-page className="flex flex-col gap-6">
        <div className="flex max-w-[720px] flex-col gap-2">
          <h1 className="m-0 font-display text-4xl font-medium lg:text-5xl">{t("app.verify.title")}</h1>
          <p className="m-0 leading-relaxed text-haze">{t("app.verify.lede")}</p>
        </div>
        {marseille ? <DeckTag deck={reading.deck} label={t("app.deck.am.verify", { deck: t("app.deck.am.name"), count: String(count) })} /> : null}
        {drawnBy ? (
          <p role="note" className="m-0 max-w-[720px] rounded-xl border border-accent/25 bg-accent/5 px-4 py-3 text-sm leading-relaxed">
            {drawnBy.ownDeck ? t("app.paid.drawn_own_deck", { name }) : t("app.paid.drawn_sealed", { name })}
          </p>
        ) : null}
        {/* A physical deck has no shuffle to check: only the note above. */}
        {drawnBy?.ownDeck ? null : <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2">
          {reveal.map((r) => {
            const deck = reading.decks.find((d) => d.stage === r.stage);
            if (!deck) return null;
            return <VerifyCheck key={r.stage} title={marseille && r.stage === "majors" ? t("app.deck.am.trumps_label") : t(TITLE[r.stage])} order={r.order} names={r.order.map((cid) => (isOracleCard(cid) ? oracleName(cid, t.locale) : cardName(cid, t.locale)))} orientations={r.orientations} salt={r.salt} fingerprint={deck.fingerprint} picks={deck.picks} />;
          })}
        </div>}
        {/* The guidance card's own seal (spec 2026-12-09 §6.3, board G10): every oracle card is upright. Both: one seal, two picks. */}
        {reading.guidance?.reveal && reading.guidance.card && reading.guidance.fingerprint ? (
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2" data-testid="verify-guidance">
            <VerifyCheck
              title={t("app.guidance.verify_title")}
              order={reading.guidance.reveal.order}
              names={reading.guidance.reveal.order.map((cid) => oracleName(cid, t.locale))}
              orientations={reading.guidance.reveal.order.map(() => "upright" as const)}
              salt={reading.guidance.reveal.salt}
              fingerprint={reading.guidance.fingerprint}
              picks={reading.guidance.then?.card ? [reading.guidance.card.position, reading.guidance.then.card.position] : [reading.guidance.card.position]}
            />
          </div>
        ) : null}
        {drawnBy?.ownDeck ? null : <p className="m-0 text-xs text-muted">{t("app.verify.footnote")}</p>}
      </div>
  );
}
