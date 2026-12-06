import { useEffect, useState } from "react";
import { CardFace } from "@astro/ui";
import { useParams } from "react-router";
import { isMarseille } from "@astro/cards";
import { DeckTag } from "@/components/DeckTag";
import { FLIP_MS, FLIP_SKIP_EVENT, FlipCard } from "@/components/draw/FlipCard";
import { deckFace } from "@/lib/deck";
import { DeleteReading } from "@/components/journal/DeleteReading";
import { ReadingNotes } from "@/components/journal/ReadingNotes";
import { ShareButton } from "@/components/share/ShareButton";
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
import { formatDate } from "@astro/copy/dates";

// Ported from apps/app/app/reading/[id]/page.tsx (same markup); data from GET /api/reading/:id.
const POSITIONS = ["past", "present", "future"] as const;
const LABEL = { past: "app.draw.past", present: "app.draw.present", future: "app.draw.future" } as const;

const dayLabel = (r: Reading, t: T) => formatDate(r.localDay, "UTC", t.locale);
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Liquid glass "Skip" while the cards turn over: lands every card at once. Hidden once they've landed. */
function SkipFlip({ label }: { label: string }) {
  const [shown, setShown] = useState(() => !reducedMotion());
  useEffect(() => {
    const t = window.setTimeout(() => setShown(false), FLIP_MS + 500); // the last card starts up to 400 ms later
    return () => window.clearTimeout(t);
  }, []);
  if (!shown) return null;
  return (
    <button type="button" className="glass glass-btn fixed right-3 top-1.5 z-40 min-h-11 px-5 lg:bottom-8 lg:right-8 lg:top-auto" onClick={() => { window.dispatchEvent(new Event(FLIP_SKIP_EVENT)); setShown(false); }}>
      {label}
    </button>
  );
}

/** Three pairs on phones: a glass Past / Present / Future switcher that jumps to each pair; its lens follows the pair on screen. */
function PairJump({ label, names }: { label: string; names: Record<(typeof POSITIONS)[number], string> }) {
  const [now, setNow] = useState<(typeof POSITIONS)[number]>("past");
  useEffect(() => {
    const sections = POSITIONS.map((p) => document.getElementById(`pair-${p}`)).filter((el): el is HTMLElement => el !== null);
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      let best: string | null = null;
      let top = 0;
      for (const [id, r] of seen) if (r > top) { top = r; best = id; }
      if (best) setNow(best.replace("pair-", "") as (typeof POSITIONS)[number]);
    }, { rootMargin: "-120px 0px -40% 0px", threshold: [0, 0.25, 0.5, 0.75, 1] });
    sections.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <nav aria-label={label} className="glass sticky top-[64px] z-20 grid grid-cols-3 gap-1 rounded-full p-1 lg:hidden">
      {POSITIONS.map((p) => (
        <a key={p} href={`#pair-${p}`} aria-current={p === now ? "location" : undefined} className={`flex min-h-10 items-center justify-center rounded-full text-sm font-semibold no-underline ${p === now ? "glass-lens text-moon" : "text-haze"}`}>
          {names[p]}
        </a>
      ))}
    </nav>
  );
}

export default function ReadingPage() {
  const { id = "" } = useParams();
  const { t: tr, user } = useSession();
  useTitle(tr("app.reading.meta"));
  // The private switch can change on this page; a private reading has no Share button.
  const [privateNow, setPrivateNow] = useState<boolean | null>(null);
  const { data, error } = useData<{ reading: Reading; note: string | null }>(`/api/reading/${encodeURIComponent(id)}`);
  // An Astro Marseille reading waits for its line art and meanings (their own files) before it shows.
  const marseilleDeck = data ? isMarseille(data.reading.deck) : false;
  const marseille = useMarseille(marseilleDeck);
  const meaningOf = useMeaning(data?.reading.deck);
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
    go(reading.spread === "one" ? "/draw/one" : "/draw/three", { replace: true });
    return <Loading />;
  }
  if (marseilleDeck && !marseille) return <Loading />;
  // Astro Marseille's cards show its line art, Marseille numeral and French title over Astro's name (boards B3, B4).
  const face = (cardId: string) => deckFace(tr, reading.deck, cardId, marseille?.art);

  const names: [string, string, string] = [tr("app.draw.past"), tr("app.draw.present"), tr("app.draw.future")];
  const positions = sharePositions(reading, names, tr.locale);
  // Astro's meaning for each pair (or the one card), for the optional reading line on the image.
  const shareLines = positions.map((p, i) => {
    const [a, b] = p.cards.map((_, k) => {
      const c = reading.spread === "one" ? reading.decks[0]!.cards[0]! : reading.decks.find((d) => d.stage === (k ? "minors" : "majors"))!.cards[i]!;
      return describe(c.cardId, c.orientation, tr, meaningOf);
    });
    if (!a) return "";
    if (!b) return a.side.summary;
    return pairText({ meaning: a.meaning, name: a.card.name, reversed: a.reversed }, { meaning: b.meaning, name: b.card.name, reversed: b.reversed }, POSITIONS[i]!, tr.locale).theme;
  }).filter(Boolean);
  const share = (
    <ShareButton
      day={reading.localDay}
      hasQuestion={false}
      hasLines={shareLines.length > 0}
      input={{ label: tr(reading.spread === "one" ? "app.share.label_today" : "app.share.label_three"), date: dayLabel(reading, tr), positions, question: null, lines: shareLines, verified: true, host: window.location.host, copy: { invite: tr("app.share.invite"), fair: tr("app.share.fair") } }}
      className="glass-tint glass-btn"
    />
  );
  // Liquid glass actions (boards L3, L5): Notes (jumps to the journal note) and Share, the screen's one tinted action.
  // Phones: a bar floating above the tabs; desktop: a row at the top right.
  const showShare = !(privateNow ?? reading.private);
  const actions = showShare || user ? (
    <div className="reading-actions">
      {user ? (
        <a href="#notes-h" className="glass glass-circle" aria-label={tr("app.notes.heading")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
        </a>
      ) : null}
      {showShare ? share : null}
    </div>
  ) : null;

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
      <a href={`/reading/${reading.sessionId}/verify`}>{tr("app.reading.verify_link")}</a>
      <p className="m-0 text-xs text-muted">{tr("app.reading.disclaimer")}</p>
    </div>
  );

  if (reading.spread === "one") {
    const drawn = reading.decks[0]?.cards[0];
    if (!drawn) return <Failed error={new ApiError(404, "not_found")} />;
    const t = describe(drawn.cardId, drawn.orientation, tr, meaningOf);
    const printed = face(drawn.cardId);
    return (
      <article data-page className="flex flex-col gap-6 pb-24 lg:grid lg:grid-cols-[minmax(220px,300px)_1fr] lg:items-start lg:gap-x-12 lg:pb-0">
        <SkipFlip label={tr("app.reading.skip")} />
        <div className="flex items-center justify-between gap-4 lg:col-span-2">
          <p className="eyebrow">{tr("app.reading.one_eyebrow", { date: dayLabel(reading, tr) })}</p>
          {actions}
        </div>
        <div className="reading-glow flex flex-col items-center gap-2 py-2 lg:sticky lg:top-8 lg:row-span-4 lg:items-start">
          <div className="max-lg:[transform:perspective(800px)_rotateX(5deg)_rotateY(-9deg)]">
            <FlipCard width={152} height={258} sparks><CardFace locale={tr.locale} id={t.card.id} size="md" reversed={t.reversed} className="!h-full !w-full" deck={printed} /></FlipCard>
          </div>
          {t.reversed ? <span className="card-reversed">{tr("app.card.reversed")}</span> : null}
          <DeckTag deck={reading.deck} className="mt-1" />
        </div>
        <header className="flex flex-col gap-2">
          {printed ? <p className="m-0 font-mono text-sm tracking-[0.04em] text-gold">{[printed.numeral, printed.title].filter(Boolean).join(" · ")}</p> : null}
          <h1 className="m-0 font-display text-[clamp(2rem,8.6vw,3rem)] font-medium leading-none">{t.title}</h1>
          <p className="m-0 text-sm text-muted">{t.line}</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {t.card.keywords.map((k) => <li key={k} className="rounded-full border border-accent/30 px-3 py-1 text-xs text-haze">{k}</li>)}
          </ul>
        </header>
        <section aria-labelledby="meaning" className="flex flex-col gap-4">
          <h2 id="meaning" className="eyebrow">{tr("app.reading.meaning")}</h2>
          <p data-testid="meaning-summary" className="m-0 font-display text-2xl leading-snug">{t.side.summary}</p>
          {t.side.body.map((p, i) => <p key={i} className="m-0 leading-relaxed text-haze">{p}</p>)}
        </section>
        {footer}
      </article>
  );
  }

  const majorsDeck = reading.decks.find((d) => d.stage === "majors");
  const minorsDeck = reading.decks.find((d) => d.stage === "minors");
  return (
    <article data-page className="flex flex-col gap-8 pb-24 lg:pb-0">
      <SkipFlip label={tr("app.reading.skip")} />
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="eyebrow">{tr("app.reading.three_eyebrow", { date: dayLabel(reading, tr) })}</p>
          <h1 className="m-0 font-display text-4xl font-medium leading-tight">{tr("app.reading.three_title")}</h1>
        </div>
        {actions}
      </div>
      <PairJump label={tr("app.reading.jump")} names={{ past: tr("app.draw.past"), present: tr("app.draw.present"), future: tr("app.draw.future") }} />
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-3 lg:gap-0">
      {POSITIONS.map((pos, i) => {
        const major = majorsDeck?.cards[i];
        const minor = minorsDeck?.cards[i];
        if (!major || !minor) return null;
        const m = describe(major.cardId, major.orientation, tr, meaningOf);
        const c = describe(minor.cardId, minor.orientation, tr, meaningOf);
        const text = pairText({ meaning: m.meaning, name: m.card.name, reversed: m.reversed }, { meaning: c.meaning, name: c.card.name, reversed: c.reversed }, pos, tr.locale);
        return (
          <section key={pos} id={`pair-${pos}`} aria-labelledby={`h-${pos}`} className={`flex scroll-mt-32 flex-col gap-4 border-t border-moon/10 pt-6 lg:px-6 lg:pb-6 ${pos === "present" ? "pair-now" : ""}`}>
            <h2 id={`h-${pos}`} className={`eyebrow ${pos === "present" ? "lg:text-accent" : ""}`}>{tr(LABEL[pos])}</h2>
            <div className="reading-glow flex items-end gap-3">
              <div className="flex flex-col items-center gap-1.5">
                <FlipCard width={92} height={156} delay={i * 160} sparks={pos === "present"}><CardFace locale={tr.locale} id={m.card.id} size="sm" reversed={m.reversed} className="!h-full !w-full" deck={face(m.card.id)} /></FlipCard>
                {m.reversed ? <span className="card-reversed">{tr("app.card.reversed")}</span> : null}
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <FlipCard width={76} height={124} delay={i * 160 + 80}><CardFace locale={tr.locale} id={c.card.id} size="sm" label={tr("app.card.clarifier")} reversed={c.reversed} className="!h-full !w-full" deck={face(c.card.id)} /></FlipCard>
                {c.reversed ? <span className="card-reversed">{tr("app.card.reversed")}</span> : null}
              </div>
            </div>
            <p className="m-0 font-display text-2xl leading-snug">{m.title} <span className="text-muted">{tr("app.reading.with")}</span> {c.title}</p>
            <p data-testid="meaning-summary" className="m-0 leading-relaxed">{text.theme}</p>
            <p className="m-0 leading-relaxed text-haze">{text.clarifier}</p>
            <details className="text-sm">
              <summary className="cursor-pointer text-accent">{tr("app.reading.read_both")}</summary>
              <div className="mt-3 flex flex-col gap-3 leading-relaxed text-haze">
                <p className="m-0 font-semibold text-moon">{m.title}</p>
                {m.side.body.map((p, k) => <p key={`m${k}`} className="m-0">{p}</p>)}
                <p className="m-0 font-semibold text-moon">{c.title}</p>
                {c.side.body.map((p, k) => <p key={`c${k}`} className="m-0">{p}</p>)}
              </div>
            </details>
          </section>
        );
      })}
      </div>
      <DeckTag deck={reading.deck} />
      {footer}
    </article>
  );
}
