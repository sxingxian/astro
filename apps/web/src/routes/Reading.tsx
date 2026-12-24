import { useState } from "react";
import { CardFace } from "@astro/ui";
import { useParams } from "react-router";
import { isMarseille } from "@astro/cards";
import { DeckTag } from "@/components/DeckTag";
import { deckFace } from "@/lib/deck";
import { DeleteReading } from "@/components/journal/DeleteReading";
import { ReadingNotes } from "@/components/journal/ReadingNotes";
import { ShareSheet } from "@/components/share/ShareSheet";
import { sharePositions } from "@/lib/share/input";
import { describe } from "@/lib/draw/describe";
import type { Reading } from "@astro/app-core/draw/service";
import { ApiError } from "../api";
import { Failed, Loading, useData } from "../data";
import { go } from "../nav";
import { pairText } from "@astro/meanings";
import { useMarseille } from "../marseille";
import { useMeaning } from "../meaning";
import { useSession, useTitle, type T } from "../session";
import { GlassBar } from "../shell/GlassBar";
import { formatDate } from "@astro/copy/dates";
import { GuidanceBlock, guidanceAt, shareGuidance } from "../guidance/GuidanceBlock";
import { useOracle } from "../oracle";
import { oracleName } from "@astro/cards";
import { SPREAD_POSITIONS, isExtraSpread } from "@astro/draw";
import { bondLine, SpreadNotes, TakeAway } from "../reading/SpreadNotes";
import { CardDetails } from "../reading/CardDetails";
import { CardOpening } from "../reading/CardOpening";
import { Wheel } from "../reading/Wheel";

// Data from GET /api/reading/:id. Horizon (owner, 24 Dec): one card opens large in front of the world (CardOpening), three
// stand on it and turn (Wheel). Cards turn over when they're picked, so here they are already face up.
const POSITIONS = ["past", "present", "future"] as const;
const LABEL = { past: "app.draw.past", present: "app.draw.present", future: "app.draw.future" } as const;
/** Oracle three's positions, in drawing order (spec 2026-12-20 §5.1). */
const ORACLE_POSITIONS = ["keep", "release", "embrace"] as const;

const dayLabel = (r: Reading, t: T) => formatDate(r.localDay, "UTC", t.locale);
/** A keyword inside a sentence: lower case in English ("From upheaval to hope…"). */
const inLine = (word: string, t: T) => (t.locale === "zh" ? word : word.toLowerCase());
const Icon = {
  shield: <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  share: <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  note: <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
};

export default function ReadingPage() {
  const { id = "" } = useParams();
  const { t: tr, user } = useSession();
  useTitle(tr("app.reading.meta"));
  // The private switch can change on this page; a private reading has no Share button.
  const [privateNow, setPrivateNow] = useState<boolean | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const { data, error } = useData<{ reading: Reading; note: string | null }>(`/api/reading/${encodeURIComponent(id)}`);
  // An Astro Marseille reading waits for its line art and meanings (their own files) before it shows.
  const marseilleDeck = data ? isMarseille(data.reading.deck) : false;
  const marseille = useMarseille(marseilleDeck);
  const meaningOf = useMeaning(data?.reading.deck);
  // A drawn Astro Oracle guidance card waits for its face and meaning (their own files) before the page shows.
  const g = data?.reading.guidance ?? null;
  // An oracle reading (spec 2026-12-20 §5) is all Astro Oracle cards.
  const isOracle = data?.reading.spread === "oracle_one" || data?.reading.spread === "oracle_three";
  const oracle = useOracle(isOracle || Boolean(g && g.source === "sealed" && g.picked));
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { reading, note } = data;
  if (reading.kind === "own") {
    go(`/own/${reading.sessionId}`, { replace: true });
    return <Loading />;
  }
  if (reading.kind === "season") {
    go(`/season/${reading.sessionId}`, { replace: true });
    return <Loading />;
  }
  if (reading.status !== "complete") {
    go(reading.spread === "one" ? "/draw/one" : reading.spread === "oracle_one" ? "/draw/oracle-one" : reading.spread === "oracle_three" ? "/draw/oracle-three" : isExtraSpread(reading.spread) ? `/draw/spread/${reading.spread}` : "/draw/three", { replace: true });
    return <Loading />;
  }
  if (marseilleDeck && !marseille) return <Loading />;
  if ((isOracle || (g && g.source === "sealed" && g.picked)) && !oracle) return <Loading />;
  // The guidance card sits before the tarot's meaning as the Theme, after it as the Advice (spec 2026-12-09 §6.3).
  const guidanceBlock = (role: "theme" | "advice", band = false) =>
    guidanceAt(g, role) ? <GuidanceBlock guidance={guidanceAt(g, role)!} pair={role === "advice" && g?.then ? g : undefined} sessionId={reading.sessionId} oracle={oracle} t={tr} band={band} /> : null;
  // Astro Marseille's cards show its line art, Marseille numeral and French title over Astro's name (boards B3, B4).
  const face = (cardId: string) => deckFace(tr, reading.deck, cardId, marseille?.art);

  // Professional spreads (Part 5): their own positions, one card each.
  const extra = isExtraSpread(reading.spread) ? reading.spread : null;
  const extraNames = extra ? SPREAD_POSITIONS[extra].map((p) => tr(`app.spreads.${extra}_${p}` as "app.spreads.sao_situation")) : [];
  const names: readonly string[] = extra ? extraNames : isOracle ? [tr("app.oracle.keep"), tr("app.oracle.release"), tr("app.oracle.embrace")] : [tr("app.draw.past"), tr("app.draw.present"), tr("app.draw.future")];
  const positions = sharePositions(reading, names, tr.locale);
  // Astro's meaning for each pair (or the one card), for the optional reading line on the image; an oracle card's
  // own message for the card of the day.
  const shareLines = extra ? [] : isOracle ? (reading.spread === "oracle_one" && oracle && reading.decks[0]?.cards[0] ? [oracle.meaning(reading.decks[0].cards[0].cardId).asAdvice] : []) : positions.map((p, i) => {
    const [a, b] = p.cards.map((_, k) => {
      const c = reading.spread === "one" ? reading.decks[0]!.cards[0]! : reading.decks.find((d) => d.stage === (k ? "minors" : "majors"))!.cards[i]!;
      return describe(c.cardId, c.orientation, tr, meaningOf);
    });
    if (!a) return "";
    if (!b) return a.side.summary;
    return pairText({ meaning: a.meaning, name: a.card.name, reversed: a.reversed }, { meaning: b.meaning, name: b.card.name, reversed: b.reversed }, POSITIONS[i]!, tr.locale).theme;
  }).filter(Boolean);
  const showShare = !(privateNow ?? reading.private);
  const shareSheet = showShare ? (
    <ShareSheet
      open={shareOpen}
      onClose={() => setShareOpen(false)}
      fileName={`astro-${/^\d{4}-\d{2}-\d{2}$/.test(reading.localDay) ? reading.localDay : "draw"}.png`}
      hasQuestion={false}
      hasLines={shareLines.length > 0}
      pairs={positions.length > 1}
      input={{ label: tr(reading.spread === "one" ? "app.share.label_today" : reading.spread === "oracle_one" ? "app.oracle.share_one" : reading.spread === "oracle_three" ? "app.oracle.share_three" : "app.share.label_three"), date: dayLabel(reading, tr), positions, question: null, lines: shareLines, verified: true, guidance: shareGuidance(reading.guidance, tr), host: window.location.host, copy: { invite: tr("app.share.invite"), fair: tr("app.share.fair") } }}
    />
  ) : null;
  const verifyHref = `/reading/${reading.sessionId}/verify`;
  // Today's focus (professional reader plan, Part 3): a tag at the top and a line under the question to sit with.
  const focusTag = reading.focus ? <p data-testid="reading-focus" className="m-0 text-sm text-accent">{tr(`app.focus.for_${reading.focus}`)}</p> : null;
  const lens = reading.focus ? tr(`app.focus.reflect_${reading.focus}`) : null;
  const fp = reading.decks[0]?.fingerprint ?? "";
  // L5: the verify link and the seal, in mono under the heading (desktop; phones have the shield in the top bar).
  const sealLine = (
    <a href={verifyHref} className="hidden w-fit items-center gap-2 text-sm text-haze no-underline lg:flex">
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="#C3D7FF" strokeWidth="1.8" strokeLinecap="round" /></svg>
      <span className="text-accent">{tr("app.reading.verify_link")}</span>
      {fp ? <span aria-hidden="true">· {tr("app.reading.seal", { fp: "" }).trim()} <span className="normal-case">{`${fp.slice(0, 6)}…${fp.slice(-4)}`}</span></span> : null}
    </a>
  );

  const list = (words: readonly string[]) => words.join(tr.locale === "zh" ? "、" : ", ");
  // Beside a single card: its day, which way up it came, and what it was drawn for.
  const aside = (upright?: boolean) => (
    <>
      <span>{dayLabel(reading, tr)}</span>
      {upright === undefined ? null : <span className={upright ? "" : "text-gold"}>{tr(upright ? "app.card.upright" : "app.card.reversed")}</span>}
      {focusTag}
      {sealLine}
    </>
  );

  // Phones: the glass bar floats at the bottom, Notes and the one tinted action (L3, L4).
  const phoneBar = (
    <div className="reading-actions lg:hidden">
      {user ? <a href="#notes-h" className="glass glass-circle" aria-label={tr("app.notes.heading")}>{Icon.note}</a> : null}
      <a href="/ask" className="glass-tint glass-btn">{tr("app.reading.ask")}</a>
    </div>
  );
  // Desktop: Share and Notes share one glass capsule; Ask is the tinted one (L5).
  const deskRow = (
    <div className="hidden items-center gap-3 lg:flex">
      {showShare || user ? (
        <div className="glass flex items-center rounded-full p-1">
          {showShare ? <button type="button" aria-label={tr("app.share.button")} className="glass-btn min-h-10 bg-transparent px-4 text-[14px] text-inherit" onClick={() => setShareOpen(true)}>{Icon.share}{tr("app.reading.share_short")}</button> : null}
          {showShare && user ? <span aria-hidden="true" className="my-2 w-px self-stretch bg-white/20" /> : null}
          {user ? <a href="#notes-h" aria-label={tr("app.notes.heading")} className="glass-btn min-h-10 px-4 text-[14px] text-inherit">{Icon.note}{tr("app.reading.note_short")}</a> : null}
        </div>
      ) : null}
      <a href="/ask" className="glass-tint glass-btn min-h-12">{tr("app.reading.ask")}</a>
    </div>
  );
  // The phone top bar's end: check the shuffle and share in one glass capsule (L3); share alone on Three pairs (L4).
  const barShare = showShare ? <button type="button" aria-label={tr("app.share.button")} onClick={() => setShareOpen(true)}>{Icon.share}</button> : null;

  const footer = (
    <div className="flex flex-col gap-4">
      {user ? (
        <>
          <ReadingNotes sessionId={reading.sessionId} note={note} isPrivate={reading.private} onPrivateChange={setPrivateNow} />
          <p className="m-0 text-sm text-muted">{tr("app.reading.saved")}</p>
          {reading.kind === "daily" ? <DeleteReading sessionId={reading.sessionId} onDeleted={() => go("/journal", { replace: true })} /> : null}
        </>
      ) : (
        <div className="panel flex flex-col gap-3 p-5">
          <p className="m-0 font-display text-2xl">{tr("app.reading.keep_title")}</p>
          <p className="m-0 text-sm leading-relaxed text-haze">{tr("app.reading.keep_text")}</p>
          <a className="btn-primary" href="/sign-up">{tr("app.reading.keep_button")}</a>
        </div>
      )}
      <p className="m-0 text-xs text-muted">{tr("app.reading.disclaimer")} <a href="/how-we-read">{tr("app.how.meta")}</a></p>
    </div>
  );

  if (isOracle && oracle) {
    const cards = reading.decks[0]?.cards ?? [];
    if (!cards.length) return <Failed error={new ApiError(404, "not_found")} />;
    const three = reading.spread === "oracle_three";
    // Board W2: the card of the day with its message and "Try today" (the card's Advice line).
    if (!three) {
      const id = cards[0]!.cardId;
      const m = oracle.meaning(id);
      return (
        <>
          <GlassBar back="/today" end={<div className="glass glass-group"><a href={verifyHref} aria-label={tr("app.reading.verify_link")}>{Icon.shield}</a>{barShare}</div>} />
          <article data-page data-testid="oracle-reading" className="relative z-[21] flex flex-col gap-6 pb-28 lg:pb-0">
            <CardOpening face={<oracle.Face id={id} size="md" locale={tr.locale} />} name={oracleName(id, tr.locale)} aside={aside()}>
              <p className="m-0 text-haze">{list(m.keywords)}</p>
              <p data-testid="meaning-summary" className="open-lead">{m.message}</p>
              <p className="m-0 leading-relaxed"><span className="block text-sm text-gold">{tr("app.oracle.try_today")}</span>{m.asAdvice}</p>
              {deskRow}
            </CardOpening>
            <div className="open-rest flex flex-col gap-6">
              <TakeAway question={m.reflect} affirmation={m.affirmation} lens={lens} signedIn={Boolean(user)} t={tr} />
              {footer}
            </div>
          </article>
          {phoneBar}
          {shareSheet}
        </>
      );
    }
    // Boards W3 (phones) and W4 (desktop): Keep, Release and Embrace, each with its position line and the card's message.
    return (
      <>
        <GlassBar back="/today" center={dayLabel(reading, tr)} end={<div className="glass glass-group"><a href={verifyHref} aria-label={tr("app.reading.verify_link")}>{Icon.shield}</a>{barShare}</div>} />
        <article data-page data-testid="oracle-reading" className="relative z-[21] flex flex-col gap-6 pb-28 lg:pb-0">
          <h1 className="sr-only">{tr("app.oracle.reading_three_title")}</h1>
          <Wheel
            label={tr("app.reading.jump")}
            start={1}
            items={cards.map((c, i) => {
              const pos = ORACLE_POSITIONS[i] ?? "keep";
              const m = oracle.meaning(c.cardId);
              return {
                key: pos,
                label: tr(`app.oracle.${pos}`),
                cards: [<oracle.Face key="card" id={c.cardId} size="md" locale={tr.locale} />],
                lines: [
                  <h2 key="name" className="wheel-name">{oracleName(c.cardId, tr.locale)}</h2>,
                  <p key="lens" className="m-0 text-haze">{tr(`app.oracle.${pos}_lens`)}</p>,
                  <p key="advice" data-testid="meaning-summary" className="open-lead">{m.asAdvice}</p>,
                  <p key="message" className="m-0 leading-relaxed text-haze">{m.message}</p>
                ]
              };
            })}
          />
          <div className="wheel-rest flex w-full items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">{focusTag}{sealLine}</div>
            {deskRow}
          </div>
          <div className="wheel-rest flex w-full flex-col gap-6">
          {cards.length === 3 ? (
            <SpreadNotes cards={[]} mixed t={tr} story={tr("app.spread.story_oracle", Object.fromEntries(cards.map((c, i) => [ORACLE_POSITIONS[i]!, inLine(oracle.meaning(c.cardId).keywords[0], tr)])))} />
          ) : null}
          {cards[2] ? <TakeAway question={oracle.meaning(cards[2].cardId).reflect} affirmation={oracle.meaning(cards[2].cardId).affirmation} lens={lens} signedIn={Boolean(user)} t={tr} /> : null}
          {footer}
          </div>
        </article>
        {phoneBar}
        {shareSheet}
      </>
    );
  }

  if (reading.spread === "one") {
    const drawn = reading.decks[0]?.cards[0];
    if (!drawn) return <Failed error={new ApiError(404, "not_found")} />;
    const t = describe(drawn.cardId, drawn.orientation, tr, meaningOf);
    const printed = face(drawn.cardId);
    return (
      <>
        <GlassBar
          back="/today"
          end={
            <div className="glass glass-group">
              <a href={verifyHref} aria-label={tr("app.reading.verify_link")}>{Icon.shield}</a>
              {barShare}
            </div>
          }
        />
        <article data-page className="relative z-[21] flex flex-col gap-6 pb-28 lg:pb-0">
          <CardOpening
            face={<CardFace locale={tr.locale} id={t.card.id} size="md" reversed={t.reversed} deck={printed} />}
            name={t.card.name}
            aside={aside(!t.reversed)}
            above={printed ? <p className="m-0 font-mono text-sm tracking-[0.04em] text-gold">{[printed.numeral, printed.title].filter(Boolean).join(" · ")}</p> : null}
          >
            <p className="m-0 text-haze">{list(t.card.keywords)}</p>
            <h2 id="meaning" className="sr-only">{tr("app.reading.meaning")}</h2>
            <p data-testid="meaning-summary" className="open-lead">{t.side.summary}</p>
            {t.side.body.map((p, i) => <p key={i} className="m-0 leading-relaxed text-haze">{p}</p>)}
            {deskRow}
          </CardOpening>
          <div className="open-rest flex flex-col gap-6">
            <DeckTag deck={reading.deck} />
            {guidanceBlock("theme")}
            <CardDetails cardId={t.card.id} t={tr} marseille={marseilleDeck} />
            {guidanceBlock("advice")}
            <TakeAway question={t.meaning.reflect} lens={lens} signedIn={Boolean(user)} t={tr} />
            {footer}
          </div>
        </article>
        {phoneBar}
        {shareSheet}
      </>
    );
  }

  if (extra) {
    const positions = SPREAD_POSITIONS[extra];
    const cards = (reading.decks[0]?.cards ?? []).map((c) => describe(c.cardId, c.orientation, tr, meaningOf));
    if (cards.length !== positions.length) return <Failed error={new ApiError(404, "not_found")} />;
    // The card whose question closes the reading: what helps, what feeds meaning, where you stand now.
    const closing = cards[extra === "sao" ? 1 : extra === "mbs" ? 2 : 0]!;
    return (
      <>
        <GlassBar back="/today" center={dayLabel(reading, tr)} end={<div className="glass glass-group"><a href={verifyHref} aria-label={tr("app.reading.verify_link")}>{Icon.shield}</a>{barShare}</div>} />
        <article data-page data-testid="spread-reading" className="flex flex-col gap-6 pb-28 lg:pb-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <p className="eyebrow">{tr("app.spreads.eyebrow", { name: tr(`app.spreads.${extra}_title`), date: dayLabel(reading, tr) })}</p>
              <h1 className="m-0 font-display text-[28px] font-light leading-tight lg:text-[40px] lg:tracking-[-0.04em]">{tr(`app.spreads.${extra}_title`)}</h1>
              {sealLine}
              {focusTag}
            </div>
            {deskRow}
          </div>
          <ol className={`reading-glow m-0 grid list-none gap-3 p-0 ${positions.length === 5 ? "grid-cols-5" : "grid-cols-3"} lg:max-w-[640px]`}>
            {cards.map((c, i) => (
              <li key={i} className="flex flex-col items-center gap-1.5 text-center">
                <span className="eyebrow min-h-[2.5em] text-[10px] leading-tight">{names[i]}</span>
                {/* Laid out at the small face's own size (92 × 150) so long names never wrap, then scaled to fit the row. */}
                <span className={`relative block ${positions.length === 5 ? "h-[98px] w-[60px]" : "h-[124px] w-[76px]"}`}>
                  <span className={`absolute left-0 top-0 origin-top-left ${positions.length === 5 ? "scale-[0.652]" : "scale-[0.826]"}`}>
                    <CardFace locale={tr.locale} id={c.card.id} size="sm" reversed={c.reversed} deck={face(c.card.id)} />
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <SpreadNotes cards={cards.map((c) => ({ cardId: c.card.id, reversed: c.reversed }))} mixed t={tr} />
          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-5">
            {cards.map((c, i) => {
              const pos = positions[i]!;
              return (
                <section key={pos} aria-labelledby={`p-${pos}`} className="panel flex flex-col gap-2 p-5">
                  <span className="eyebrow">{names[i]}</span>
                  <h2 id={`p-${pos}`} className="m-0 font-display text-2xl font-light leading-tight">{c.title}</h2>
                  <p className="m-0 text-accent">{tr(`app.spreads.${extra}_${pos}_line` as "app.spreads.sao_situation_line")}</p>
                  <p data-testid="meaning-summary" className="m-0 leading-relaxed">{c.side.summary}</p>
                  {c.side.body.map((p, k) => <p key={k} className="m-0 text-sm leading-relaxed text-haze">{p}</p>)}
                  <CardDetails cardId={c.card.id} t={tr} marseille={marseilleDeck} />
                </section>
              );
            })}
          </div>
          <TakeAway question={closing.meaning.reflect} lens={lens} signedIn={Boolean(user)} t={tr} />
          <DeckTag deck={reading.deck} />
          {footer}
        </article>
        {phoneBar}
        {shareSheet}
      </>
    );
  }

  const majorsDeck = reading.decks.find((d) => d.stage === "majors");
  const minorsDeck = reading.decks.find((d) => d.stage === "minors");
  const pairs = POSITIONS.map((pos, i) => {
    const major = majorsDeck?.cards[i];
    const minor = minorsDeck?.cards[i];
    if (!major || !minor) return null;
    const m = describe(major.cardId, major.orientation, tr, meaningOf);
    const c = describe(minor.cardId, minor.orientation, tr, meaningOf);
    return { pos, i, m, c, text: pairText({ meaning: m.meaning, name: m.card.name, reversed: m.reversed }, { meaning: c.meaning, name: c.card.name, reversed: c.reversed }, pos, tr.locale) };
  }).filter((p) => p !== null);

  return (
    <>
      <GlassBar back="/today" center={tr("app.reading.three_eyebrow", { date: dayLabel(reading, tr) })} end={<div className="glass glass-group"><a href={verifyHref} aria-label={tr("app.reading.verify_link")}>{Icon.shield}</a>{barShare}</div>} />
      <article data-page className="relative z-[21] flex flex-col gap-6 pb-28 lg:pb-0">
        <h1 className="sr-only">{tr("app.reading.three_title")}</h1>
        <Wheel
          label={tr("app.reading.jump")}
          start={1}
          items={pairs.map(({ pos, m, c, text }) => ({
            key: pos,
            label: tr(LABEL[pos]),
            cards: [
              <CardFace key="theme" locale={tr.locale} id={m.card.id} size="md" reversed={m.reversed} deck={face(m.card.id)} />,
              <CardFace key="clarifier" locale={tr.locale} id={c.card.id} size="md" label={tr("app.card.clarifier")} reversed={c.reversed} deck={face(c.card.id)} />
            ],
            lines: [
              <h2 key="name" className="wheel-name">{m.title} <span className="text-haze">{tr("app.reading.with")}</span> {c.title}</h2>,
              <p key="theme" data-testid="meaning-summary" className="open-lead">{text.theme}</p>,
              <p key="clarifier" className="m-0 leading-relaxed text-haze">{text.clarifier}</p>,
              <p key="bond" data-testid="pair-bond" className="m-0 text-sm leading-relaxed text-haze">{bondLine(m.card.id, c.card.id, tr)}</p>,
              <details key="both" className="text-sm">
                <summary className="cursor-pointer text-accent">{tr("app.reading.read_both")}</summary>
                <div className="mt-3 flex flex-col gap-3 leading-relaxed text-haze">
                  <p className="m-0 font-semibold text-moon">{m.title}</p>
                  {m.side.body.map((p, k) => <p key={`m${k}`} className="m-0">{p}</p>)}
                  <CardDetails cardId={m.card.id} t={tr} title={`${tr("app.details.title")} · ${m.card.name}`} marseille={marseilleDeck} />
                  <p className="m-0 font-semibold text-moon">{c.title}</p>
                  {c.side.body.map((p, k) => <p key={`c${k}`} className="m-0">{p}</p>)}
                  <CardDetails cardId={c.card.id} t={tr} title={`${tr("app.details.title")} · ${c.card.name}`} marseille={marseilleDeck} />
                </div>
              </details>
            ]
          }))}
        />
        <div className="wheel-rest flex w-full items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">{focusTag}{sealLine}</div>
          {deskRow}
        </div>
        <div className="wheel-rest flex w-full flex-col gap-6">
        {pairs.length === 3 ? (
          <SpreadNotes
            cards={[...pairs.map((p) => ({ cardId: p.m.card.id, reversed: p.m.reversed })), ...pairs.map((p) => ({ cardId: p.c.card.id, reversed: p.c.reversed }))]}
            mixed={false}
            story={tr("app.spread.story_three", { past: inLine(pairs[0]!.m.card.keywords[0], tr), present: inLine(pairs[1]!.m.card.keywords[0], tr), future: inLine(pairs[2]!.m.card.keywords[0], tr) })}
            t={tr}
          />
        ) : null}
        {guidanceBlock("theme", true)}
        {guidanceBlock("advice", true)}
        <TakeAway question={pairs.find((p) => p.pos === "present")?.m.meaning.reflect} lens={lens} signedIn={Boolean(user)} t={tr} />
        <DeckTag deck={reading.deck} />
        {footer}
        </div>
      </article>
      {phoneBar}
      {shareSheet}
    </>
  );
}
