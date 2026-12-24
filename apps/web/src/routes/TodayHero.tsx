import type { StartResult } from "@astro/app-core/draw/service";
import { cardName, isMarseille, oracleName } from "@astro/cards";
import { CardBack, CardFace } from "@astro/ui";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { deckFace } from "@/lib/deck";
import type { ReadMode } from "../guidance/ReadMode";
import { useMarseilleArt } from "../marseille";
import { useOracle } from "../oracle";
import type { T } from "../session";
import { hero } from "../world/hero";
import { risenRadius, WIDE } from "../world/place";

/** The most deck cards that can show at once along the edge, on the widest screen. */
const DECK = 25;

/** Everything in the opening is placed from its own size and the room left between the words (ending at `top`) and the buttons (starting at `bottom`). */
function measure(width: number, height: number, top: number, bottom: number): Record<string, string> {
  const wide = width >= WIDE;
  const radius = risenRadius(width);
  const gap = wide ? 6 : height * 0.075;
  const foot = Math.min(height * (wide ? 0.669 : 0.617) - gap, bottom - 14);
  const edge = Math.round(foot + gap);
  const card = Math.max(96, Math.min(height * (wide ? 0.396 : 0.283), 330, foot - top - 14));
  const deck = card * (wide ? 0.367 : 0.395);
  const step = ((deck * 1.02) / (radius + deck * 0.25)) * (180 / Math.PI);
  return {
    "--edge": `${edge}px`,
    "--radius": `${radius.toFixed(1)}px`,
    "--card-top": `${(foot - card).toFixed(1)}px`,
    "--card-scale": (card / 216).toFixed(4),
    "--deck-w": `${deck.toFixed(1)}px`,
    "--step": `${step.toFixed(3)}deg`,
    "--turn": `${(step / (wide ? 0.7 : 1.1)).toFixed(1)}s`
  };
}

/** Today's opening (Horizon, owner 24 Dec): today's card, face down until it's drawn, over the edge of the glass world. */
export function TodayHero({ t, mode, one, three, member, greeting, switcher, note }: { t: T; mode: ReadMode; one: StartResult | null; three: StartResult | null; member: boolean; greeting: ReactNode; switcher: ReactNode; note: string | null }) {
  const box = useRef<HTMLElement>(null);
  const edge = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLAnchorElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !edge.current || !words.current || !actions.current) return;
    const [line, above, below] = [edge.current, words.current, actions.current];
    let leave = () => {};
    const fit = () => {
      for (const [k, v] of Object.entries(measure(el.clientWidth, el.clientHeight, above.offsetTop + above.offsetHeight, below.offsetTop))) el.style.setProperty(k, v);
      leave = hero.set({ edge: line, light: card.current });
    };
    fit();
    const size = new ResizeObserver(fit);
    for (const box of [el, above, below]) size.observe(box);
    return () => {
      size.disconnect();
      leave();
    };
  }, []);

  const oracleMode = mode === "oracle";
  const drawn = one?.status === "complete" ? one.decks[0]?.cards[0] : undefined;
  // A drawn card's own art comes in its own file; the back shows until it's here, and stays if it can't be fetched.
  const art = useMarseilleArt(Boolean(drawn && !oracleMode && isMarseille(one?.deck ?? "astro")), { optional: true, wait: true });
  const oracle = useOracle(Boolean(drawn && oracleMode));
  const reversed = drawn?.orientation === "reversed";
  const name = drawn ? (oracleMode ? oracleName(drawn.cardId, t.locale) : cardName(drawn.cardId, t.locale)) : null;
  const heading = name ? (reversed ? t("app.card.reversed_title", { name }) : name) : t("app.today.rising");
  const back = (extra = "") => (oracleMode ? <span className={`oracle-back ${extra}`} /> : <CardBack />);
  const face =
    !drawn ? back()
    : oracleMode ? (oracle ? <oracle.Face id={drawn.cardId} size="md" locale={t.locale} /> : back())
    : isMarseille(one?.deck ?? "astro") && !art ? back()
    : <CardFace id={drawn.cardId} size="md" reversed={reversed} locale={t.locale} deck={deckFace(t, one!.deck, drawn.cardId, art ?? undefined)} />;

  const first = { href: oracleMode ? "/draw/oracle-one" : "/draw/one", draw: t(oracleMode ? "app.oracle.one_button" : "app.today.one_button") };
  const second = { href: oracleMode ? "/draw/oracle-three" : "/draw/three", draw: t(oracleMode ? "app.oracle.three_button" : "app.today.three_button"), title: t(oracleMode ? "app.oracle.three_title" : "app.today.three_title") };
  const oneHref = one?.status === "complete" ? `/reading/${one.sessionId}` : first.href;
  const threeHref = three?.status === "complete" ? `/reading/${three.sessionId}` : second.href;
  const threeOpen = member && (!three || three.status === "picking");
  // Today's card leads until it's drawn; then the three-card draw does, and the reading is one tap away beside it.
  const buttons =
    one?.status === "complete" || one?.status === "deleted" ? (
      <>
        {threeOpen ? <a className="btn-primary" href={threeHref}>{three ? t("app.today.continue") : second.draw}</a> : null}
        {one.status === "complete" ? <a className={threeOpen ? "btn-ghost" : "btn-primary"} href={oneHref}>{t("app.today.see_reading")}</a> : null}
        {!member ? <a className="btn-ghost" href="/sign-up">{t("app.today.three_locked")}</a> : null}
        {three?.status === "complete" ? <a className="btn-ghost" href={threeHref} aria-label={`${second.title}: ${t("app.today.see_reading")}`}>{second.title}</a> : null}
      </>
    ) : (
      <>
        <a className="btn-primary" href={first.href}>{one ? t("app.today.continue") : first.draw}</a>
        {!member ? <a className="btn-ghost" href="/sign-up">{t("app.today.three_locked")}</a>
          : three?.status === "deleted" ? null
          : <a className="btn-ghost" href={threeHref} aria-label={three?.status === "complete" ? `${second.title}: ${t("app.today.see_reading")}` : three ? `${second.title}: ${t("app.today.continue")}` : second.draw}>{second.title}</a>}
      </>
    );

  return (
    <section ref={box} className="hero" aria-labelledby="today-h" data-testid={oracleMode ? "oracle-draws" : "tarot-draws"}>
      <div ref={words} className="hero-words">
        {greeting}
        <h1 id="today-h" className="m-0 max-w-[340px] text-balance font-display text-[clamp(34px,10.5vw,42px)] font-light leading-[1.12] lg:max-w-none lg:text-[60px]">{heading}</h1>
      </div>
      <span ref={edge} className="hero-edge" />
      <div aria-hidden="true" className="hero-sky">
        <div className="hero-deck">
          {Array.from({ length: DECK }, (_, i) => (
            <span key={i} style={{ "--a": `calc(var(--step) * ${i - (DECK - 1) / 2})` } as CSSProperties}>{back()}</span>
          ))}
        </div>
      </div>
      {/* The same place as the main button, for a tap on the card itself; the button is what the keyboard and screen readers use. */}
      <a ref={card} href={oneHref} tabIndex={-1} aria-hidden="true" className="hero-card"><span className="sway"><span>{face}</span></span></a>
      <div ref={actions} className="hero-actions">
        <div className="hero-buttons">{buttons}</div>
        {switcher}
        {note ? <p className="hero-note m-0 text-center text-sm leading-snug text-haze">{note}</p> : null}
      </div>
    </section>
  );
}
