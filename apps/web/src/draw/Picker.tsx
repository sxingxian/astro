import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { FormError } from "@/components/AuthShell";
import { FanPicker, type FanHandle, type Pose } from "@/components/draw/FanPicker";
import { FingerprintText } from "@/components/draw/FingerprintText";
import type { DeckState, Picked, PickedCard as Card } from "@/lib/draw/client";
import { horizonFan, PHONE_FAN, STANDS } from "@/lib/draw/fan-geometry";
import { useSession } from "../session";
import { hero } from "../world/hero";
import { risenRadius, WIDE } from "../world/place";
import type { Faces } from "./faces";

interface Slot {
  position: number;
  /** Where it flies in from; null when it's simply there. */
  from: Pose | null;
  /** Its face, once the pick is saved. */
  card: Card | null;
  up: boolean;
}

/** Everything is placed from the screen's own size and the room left between the words and the buttons. */
function measure(v: { width: number; height: number; top: number; bottom: number; count: number; beside: boolean; labels: number }) {
  const wide = v.width >= WIDE;
  const world = risenRadius(v.width);
  const edge = Math.round(Math.min(v.height * (wide ? 0.75 : 0.62), v.bottom - 22));
  const g = horizonFan(world, Math.max(60, Math.min(wide ? 124 : 92, v.height * (wide ? 0.161 : 0.117))), wide ? 0.633 : 1);
  const from = v.top + 12;
  const room = Math.max(90, edge - g.cardH * STANDS - 14 - from);
  const rows = v.count > 5 ? 2 : 1;
  const across = Math.ceil(v.count / rows) * (v.beside ? 2 : 1);
  const tall = Math.min(wide ? 219 : 189, room / rows - v.labels);
  const slot = Math.min(tall / 1.6875, (Math.min(v.width, 960) - 32 - (across - 1) * (across > 3 ? 8 : 14)) / across);
  return { g, edge, room, from, slot, columns: across / (v.beside ? 2 : 1) };
}

/**
 * Picking cards (Horizon, owner 24 Dec), shared by every draw: the deck fans out along the edge of the glass world; a
 * picked card flies up to its place and turns over. Its place is saved before its face is sent, so a seen card is final.
 */
export function Picker({ title, doneTitle, note, back, deck, labels, beside, taken, deckName, fanLabel, oracle = false, faces, pick, focus, check, next, error, small, shuffling }: {
  title: string;
  /** The heading once every card is up. */
  doneTitle?: string;
  note?: ReactNode;
  /** Computers have no top bar here: a link back above the heading. */
  back?: { href: string; label: string };
  /** The deck being picked from; null while it's shuffled. */
  deck: Pick<DeckState, "size" | "picks" | "cards"> | null;
  /** One per card, in order. A single card's stands inside its place, others' above. */
  labels: string[];
  /** A turned card shown beside each place (Three pairs' themes, while choosing clarifiers). */
  beside?: ReactNode[];
  /** Places already drawn from this deck in an earlier step. */
  taken?: number[];
  /** What's in the fan, under it until a card is picked; otherwise how many cards. */
  deckName?: string;
  fanLabel: string;
  oracle?: boolean;
  faces: Faces | null;
  /** Saves these places and returns their cards. */
  pick: (positions: number[]) => Promise<Picked>;
  /** Today's focus: before the first card. */
  focus?: ReactNode;
  /** The one-off human check, in place of the cards. */
  check?: ReactNode;
  next: { label: string; go: () => void };
  error?: string | null;
  /** Fingerprints and small print, behind "Shuffled before you chose". */
  small?: ReactNode;
  shuffling?: string;
}) {
  const { t } = useSession();
  const box = useRef<HTMLElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLSpanElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const glow = useRef(1.13);
  const nextRef = useRef<HTMLButtonElement>(null);
  const fan = useRef<FanHandle>(null);
  const saving = useRef(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [over, setOver] = useState(-1);
  const [failed, setFailed] = useState(false);
  const [m, setM] = useState<ReturnType<typeof measure> | null>(null);
  const count = labels.length;
  const single = count === 1;

  useLayoutEffect(() => {
    const [el, above, below] = [box.current, words.current, controls.current];
    if (!el || !above || !below) return;
    const fit = () => {
      const wide = el.clientWidth >= WIDE;
      // One card on a computer leaves the words at the side, so the card may stand as high as it likes.
      const top = wide && single ? 0 : above.offsetTop + above.offsetHeight;
      setM(measure({ width: el.clientWidth, height: el.clientHeight, top, bottom: below.offsetTop, count, beside: Boolean(beside), labels: single ? 0 : labels.some((l) => l.length > 9) ? 42 : 24 }));
    };
    fit();
    const size = new ResizeObserver(fit);
    for (const x of [el, above, below]) size.observe(x);
    return () => size.disconnect();
  }, [count, single, Boolean(beside)]);

  // The world stands at the fan's feet, and light pours from the newest card, following it up and as it turns.
  useLayoutEffect(() => {
    if (edge.current) return hero.set({ edge: edge.current, light: slots.length ? (newest.current?.querySelector<HTMLElement>(".picked-turn") ?? null) : null, glow: () => glow.current });
  }, [m, slots.length]);

  // Coming back to a half-picked draw: its cards are already turned.
  const started = deck?.picks.join(",");
  useEffect(() => {
    if (!deck?.picks.length || slots.length) return;
    const show = (cards: Card[]) => setSlots(cards.map((card) => ({ position: card.position, from: null, card, up: false })));
    if (deck.cards?.length) return show(deck.cards);
    void pick(deck.picks).then((r) => (Array.isArray(r) ? show(r) : setFailed(true)));
  }, [started]); // once for each deck, not for each render's `pick`

  async function choose(position: number, from: Pose) {
    if (saving.current || slots.length >= count) return;
    saving.current = true;
    setFailed(false);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = slots;
    // Added to the cards as they are now, not as last drawn: an earlier card may have finished turning since.
    setSlots((s) => [...s, { position, from: calm ? null : from, card: null, up: false }]);
    const r = await pick([...before.map((s) => s.position), position]);
    saving.current = false;
    // Another tab picked first: show what it picked.
    if (r === "stale") return window.location.reload();
    const card = r?.[before.length];
    if (!card) {
      setSlots((s) => s.filter((x) => x.position !== position)); // the card goes back to the deck
      return setFailed(true);
    }
    setSlots((s) => s.map((x, i) => (i === before.length ? { ...x, card } : x)));
  }

  const all = slots.length === count;
  const done = all && slots.every((s) => s.up);
  // The keyboard carries on from the last card to the button.
  useEffect(() => {
    if (done && (document.activeElement === document.body || box.current?.contains(document.activeElement))) nextRef.current?.focus({ preventScroll: true });
  }, [done]);

  const last = slots.at(-1);
  const lastName = last?.up && last.card && faces ? faces.name(last.card) : null;
  const chosen = t("app.draw.chosen_n", { n: String(slots.length), total: String(count) });
  const seen = over >= 0 ? over : (last?.position ?? -1);
  const wait = !deck || !faces ? shuffling ?? t("app.draw.shuffling") : null;
  const says = !deck ? "" : done && single && lastName ? lastName : over >= 0 && !all ? t("app.draw.card_n", { n: String(over + 1), total: String(deck.size) }) : slots.length ? (single ? labels[0]! : chosen) : deckName ?? t("app.draw.face_down", { count: String(deck.size) });

  return (
    <section ref={box} aria-labelledby="pick-h" className="pick" data-single={single || undefined} data-started={slots.length > 0 || undefined} data-all={all || undefined}>
      <div ref={words} className="pick-words">
        {back ? <a href={back.href} className="pick-back hidden min-h-11 items-center text-haze no-underline lg:flex">{back.label}</a> : null}
        <h1 id="pick-h" className="m-0 text-balance font-display text-[clamp(24px,7vw,28px)] font-light leading-[1.15] lg:text-[44px]">{deck ? (done && doneTitle) || title : wait}</h1>
        {note ? <p className="m-0 text-[15px] leading-snug text-haze">{note}</p> : null}
        {focus ? <div className="pick-focus">{focus}</div> : null}
      </div>

      {check ? <div className="pick-check">{check}</div> : null}

      <ol aria-label={t("app.draw.picks_label", { n: String(slots.length), total: String(count) })} className="pick-slots" style={m ? ({ top: m.from, height: m.room, "--slot": `${m.slot.toFixed(1)}px`, "--k": (m.slot / 128).toFixed(4), "--columns": m.columns } as React.CSSProperties) : { visibility: "hidden" }}>
        {deck ? labels.map((label, i) => {
          const s = slots[i];
          return (
            <li key={label + i}>
              {single ? null : <span className="pick-label">{label}</span>}
              <span className="flex gap-2">
                {beside ? <span className="picked" data-still><span className="picked-art">{beside[i]}</span></span> : null}
                {s && faces ? (
                  <faces.Card key={s.position} ref={i === slots.length - 1 ? newest : undefined} from={s.from} oracle={oracle} face={s.card ? faces.face(s.card) : null} onGlow={(g) => { if (i === slots.length - 1) glow.current = g; }} onUp={() => setSlots((all) => all.map((x) => (x.position === s.position ? { ...x, up: true } : x)))} />
                ) : (
                  <span className="pick-place">{single ? label : null}</span>
                )}
              </span>
            </li>
          );
        }) : null}
      </ol>

      <span ref={edge} className="hero-edge" style={{ top: m?.edge }} />
      {deck ? (
        <div className="pick-fan" style={m ? { top: m.edge - m.g.cardH * STANDS - m.g.cardTop } : { visibility: "hidden" }}>
          <FanPicker ref={fan} g={m?.g ?? PHONE_FAN} back={oracle ? "oracle" : "tarot"} size={deck.size} picked={slots.map((s) => s.position)} locked={all || !faces} taken={taken} label={fanLabel} onPick={(i, from) => void choose(i, from)} onOver={setOver} />
        </div>
      ) : null}

      <div ref={controls} className="pick-controls">
        <div className="pick-turner">
          <button type="button" className="pick-arrow" aria-label={t("app.draw.turn_first")} onClick={() => fan.current?.turn(1)}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
          <span className="flex min-w-0 flex-col items-center gap-1.5">
            <span className="text-center text-[17px] font-medium leading-tight">{says}</span>
            <span aria-hidden="true" className="pick-line">{deck && seen >= 0 ? <i style={{ left: `${(seen / Math.max(1, deck.size - 1)) * 100}%` }} /> : null}</span>
          </span>
          <button type="button" className="pick-arrow" aria-label={t("app.draw.turn_last")} onClick={() => fan.current?.turn(-1)}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        </div>
        <span role="status" className="sr-only">{lastName ? `${lastName}. ${chosen}` : ""}</span>
        <FormError message={error ?? (failed ? t("app.draw.failed") : null)} />
        <button ref={nextRef} type="button" className="btn-primary pick-next" disabled={!done} onClick={next.go}>{next.label}</button>
        {deck ? <p className={`pick-hint m-0 text-center text-sm leading-snug text-haze lg:hidden ${all ? "invisible" : ""}`}>{t("app.draw.fan_hint")}</p> : null}
        {deck ? <p className={`m-0 hidden text-center text-sm leading-snug text-haze lg:block ${all ? "invisible" : ""}`}>{t("app.draw.desktop_hint")}</p> : null}
        {small && deck ? (
          <details className="pick-small">
            <summary>{t("app.draw.sealed_link")}</summary>
            <div>{small}</div>
          </details>
        ) : null}
      </div>
    </section>
  );
}

/** A deck's fingerprint line, or nothing before it's sealed (a reader's first pick seals it). */
export const Seal = ({ fingerprint, label }: { fingerprint?: string | null; label: string }) => (fingerprint ? <FingerprintText fingerprint={fingerprint} label={label} /> : null);
