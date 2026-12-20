import type { AskOptions } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { inDeck, type DeckId } from "@astro/cards";
import { CardFace } from "@astro/ui";
import { useState } from "react";
import { CardChooser, type CardPick } from "@/components/reader-log/CardChooser";
import { DeckRow } from "@/components/reader-log/DeckRow";
import { postJson } from "@/lib/client";
import { deckCardName, deckFace } from "@/lib/deck";
import { useData } from "../data";
import { go } from "../nav";
import { useSession, useTitle } from "../session";
import { checkoutUrl, Choice } from "./Ask";
import { typedCardBody, typedCardOk, TypedCardFields, RoleSwitch, type TypedCard } from "@/components/guidance/GuidanceFields";
import { OracleLog, WaySwitch, type LogWay } from "../oracle/OracleLog";

type Spread = "one" | "three";
type Slot = { pos: number; kind: "major" | "minor" | "card" };
const POS = ["app.draw.past", "app.draw.present", "app.draw.future"] as const;

/** Spaces in reading order, the order POST /api/own expects: one card, or Major then its Minor for each position. */
const slotsFor = (spread: Spread): Slot[] => (spread === "one" ? [{ pos: 0, kind: "card" }] : [0, 1, 2].flatMap((pos) => [{ pos, kind: "major" as const }, { pos, kind: "minor" as const }]));

/** U1: log a draw from your own deck (mockup "P5 · Log a draw"). */
export default function OwnLogPage() {
  const { t } = useSession();
  useTitle(t("app.own.log_meta"));
  const [spread, setSpread] = useState<Spread>("one");
  const [cards, setCards] = useState<(CardPick | null)[]>([null]);
  const [target, setTarget] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  // Who reads it (7 Dec): the person, free, or a paid AI reading started right after saving.
  const [reader, setReader] = useState<"self" | "ai">("self");
  const options = useData<AskOptions>("/api/own/options").data;
  const price = options?.prices[spread] ?? null;
  const aiOpen = options?.state === "open" && price !== null;
  const ai = reader === "ai" && aiOpen;
  const priceText = price === null || !options ? "" : formatMoney(price, options.currency);
  // The deck last logged with, until the person picks one here.
  const logDeck = useData<{ deck: DeckId; oracleDeck: string | null; guidanceOffered: boolean }>("/api/log-deck").data;
  const last = logDeck?.deck;
  // The guidance card (spec 2026-12-09 §6.5, board G7): none, a sealed Astro Oracle card, or one from their own deck.
  const [gSource, setGSource] = useState<"none" | "astro" | "own">("none");
  const [gRole, setGRole] = useState<"theme" | "advice">("advice");
  const [typed, setTyped] = useState<TypedCard | null>(null);
  const typedNow: TypedCard = typed ?? { role: gRole, deckName: logDeck?.oracleDeck ?? "", cardName: "", message: "" };
  const [picked, setPicked] = useState<DeckId | null>(null);
  const deck = picked ?? last ?? "astro";
  const slots = slotsFor(spread);
  const nameOf = (id: string) => deckCardName(t, t.locale, deck, id);
  // The way to read (spec 2026-12-20 §8, board W7): Tarot, Oracle (the person's own oracle deck) or Tarot + Oracle.
  const [way, setWay] = useState<LogWay>("tarot");
  const pickWay = (w: LogWay) => {
    setWay(w);
    setError(null);
    // Tarot + Oracle has a guidance card; Tarot has none.
    if (w === "tarot") setGSource("none");
    else if (w === "both" && gSource === "none") setGSource(logDeck?.guidanceOffered ? "astro" : "own");
  };
  const header = (
    <>
      <header className="flex flex-col gap-1.5">
        <h1 className="m-0 font-display text-[clamp(1.875rem,7vw,2.5rem)] font-medium leading-tight">{t("app.own.log_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.own.log_lede")}</p>
      </header>
      <WaySwitch t={t} value={way} onChange={pickWay} />
    </>
  );

  function pickDeck(d: DeckId) {
    setPicked(d);
    // Keep every card the new deck also has; only the extras go when switching back to Astro's deck.
    setCleared(cards.some((c) => c && !inDeck(d, c.id)));
    setCards((cur) => cur.map((c) => (c && inDeck(d, c.id) ? c : null)));
  }

  function pickSpread(s: Spread) {
    if (s === spread) return;
    setSpread(s);
    setCards(slotsFor(s).map(() => null));
    setError(null);
  }

  const label = (i: number) => {
    const s = slots[i]!;
    const where = s.kind === "card" ? "" : `${t(POS[s.pos]!)}: `;
    return `${where}${t(s.kind === "major" ? "app.own.slot_major" : s.kind === "minor" ? "app.own.slot_minor" : "app.own.slot_card")}`;
  };
  const taken = new Set(cards.filter((c, i): c is CardPick => c !== null && i !== target).map((c) => c.id));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (cards.some((c) => !c)) return setError(t("app.own.invalid"));
    if (gSource === "own" && !typedCardOk(typedNow)) return setError(t("app.guidance.log_bad"));
    setBusy(true);
    setError(null);
    const res = await postJson<{ id: string }>("/api/own", {
      spread,
      deck,
      positions: cards.map((c) => ({ card: c!.id, reversed: c!.reversed })),
      ...(question.trim() ? { question: question.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(gSource === "astro" ? { guidance: { kind: "astro", role: gRole } } : gSource === "own" ? { guidance: { kind: "own", ...typedCardBody(typedNow) } } : {})
    });
    if (res.ok && typeof res.data.id === "string") {
      const id = res.data.id;
      // An Astro Oracle card is drawn straight after saving; the AI reading can then be bought on the draw's page.
      if (gSource === "astro") return go(`/guidance/${id}`, { replace: true });
      if (!ai) return go(`/own/${id}`, { replace: true });
      // The draw is saved; now its AI reading. Any refusal lands on the draw's Ask page, which explains it.
      const pay = await postJson<{ url: string }>(`/api/own/${id}/checkout`, { question: question.trim() });
      const url = pay.ok ? checkoutUrl(pay.data.url) : null;
      if (url) return window.location.assign(url);
      const code = (pay.data as { error?: string }).error;
      const why = code === "email_not_verified" ? "verify" : code === "support" || code === "paused" || code === "limit" ? code : "failed";
      return go(`/own/${id}/ask?why=${why}`, { replace: true });
    }
    setBusy(false);
    const code = (res.data as { error?: string }).error;
    setError(t(code === "own_limit" ? "app.own.limit" : code === "bad_cards" ? "app.own.invalid" : code === "bad_guidance" ? "app.guidance.log_bad" : code === "bad_question" || code === "bad_note" ? "app.own.bad_text" : "app.common.went_wrong"));
  }

  if (way === "oracle") return <OracleLog t={t} header={header} deckName={logDeck?.oracleDeck ?? null} />;

  return (
    <form data-page onSubmit={save} noValidate className="flex page-narrow flex-col gap-[18px]">
      {header}

      <DeckRow value={deck} onChange={pickDeck} />
      {cleared ? <p role="status" className="-mt-2 m-0 text-xs text-muted">{t("app.deck.cleared")}</p> : null}

      <div role="radiogroup" aria-label={t("app.own.spread")} className="flex gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-sm">
        {(["one", "three"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={spread === s} onClick={() => pickSpread(s)} className={`min-h-11 flex-1 rounded-full text-sm font-medium ${spread === s ? "bg-[#16203A] text-moon" : "text-haze"}`}>
            {t(s === "one" ? "app.journal.one" : "app.journal.three")}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        <span className="eyebrow">{t(spread === "one" ? "app.own.cards_one" : "app.own.cards_three")}</span>
        {/* Card-sized spaces (the saved draw's size); a chosen card shows its face, as on every reading screen. */}
        <div className="grid grid-cols-[repeat(3,92px)] items-start gap-x-3 gap-y-3">
          {spread === "three" ? POS.map((p) => <span key={p} className="text-center text-xs text-muted">{t(p)}</span>) : null}
          {/* Majors on the top row, Minors underneath, each under its position. */}
          {(spread === "one" ? [0] : [0, 2, 4, 1, 3, 5]).map((i) => {
            const c = cards[i];
            const s = slots[i]!;
            return (
              <button key={i} type="button" onClick={() => setTarget(i)} aria-label={`${label(i)}${c ? `, ${nameOf(c.id)}${c.reversed ? `, ${t("app.card.reversed")}` : ""}` : ""}`} className="group flex flex-col items-center rounded-xl p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                {c ? (
                  <span aria-hidden="true" className="motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-active:scale-[0.97]">
                    <CardFace locale={t.locale} id={c.id} size="sm" reversed={c.reversed} reversedLabel={c.reversed ? t("app.card.reversed") : undefined} deck={deckFace(t, deck, c.id)} />
                  </span>
                ) : (
                  <span className="flex h-[150px] w-[92px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-accent/45 bg-ink px-2 text-center text-xs leading-snug text-haze transition-colors group-hover:border-accent group-hover:text-moon">
                    <span aria-hidden="true" className="text-lg text-accent">+</span>
                    {t(s.kind === "major" ? "app.own.choose_major" : s.kind === "minor" ? "app.own.choose_minor" : "app.own.choose_card")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-muted">{t("app.own.slot_hint")}</span>
      </div>

      {way === "both" ? (
      <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0" data-testid="log-guidance">
        <legend className="mb-2.5 p-0 text-sm font-medium text-haze">{t("app.guidance.log_label")}</legend>
        <div role="radiogroup" aria-label={t("app.guidance.log_label")} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-md">
          {(logDeck?.guidanceOffered ? (["none", "astro", "own"] as const) : (["none", "own"] as const)).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={gSource === k} onClick={() => setGSource(k)} className={`min-h-11 rounded-full px-2 text-[13px] font-medium ${gSource === k ? "bg-[#16203A] text-moon" : "text-haze"}`}>
              {t(k === "none" ? "app.guidance.log_none" : k === "astro" ? "app.guidance.log_astro" : "app.guidance.log_own")}
            </button>
          ))}
        </div>
        {gSource === "astro" ? (
          <>
            <RoleSwitch value={gRole} onChange={setGRole} id="own-g-role" />
            <p className="m-0 text-sm leading-relaxed text-haze">{t("app.guidance.log_astro_note")}</p>
          </>
        ) : null}
        {gSource === "own" ? (
          <>
            <TypedCardFields value={typedNow} onChange={setTyped} idPrefix="own-g" />
            <p className="m-0 text-xs leading-relaxed text-muted">{t("app.guidance.log_own_note")}</p>
          </>
        ) : null}
      </fieldset>
      ) : null}

      <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2.5 p-0 text-sm font-medium text-haze">{t("app.ask.who_label")}</legend>
        <div className="grid gap-2.5 lg:grid-cols-2">
          <Choice name="reader" compact on={!ai} onSelect={() => setReader("self")} title={t("app.own.who_self")} aside={t("app.own.who_self_body")} />
          <Choice name="reader" compact on={ai} disabled={!aiOpen} onSelect={() => setReader("ai")} title={t("app.own.who_ai")} aside={aiOpen ? priceText : options?.state === "limit" ? t("app.own.who_limit") : options ? t("app.ask.soon") : undefined}>
            {aiOpen ? <span className="text-sm text-haze">{t("app.own.who_ai_body")}</span> : null}
          </Choice>
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="own-q">{t("app.ask.question_label")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <input id="own-q" className="input" maxLength={280} value={question} onChange={(e) => setQuestion(e.target.value)} autoComplete="off" aria-describedby={ai ? "own-q-h" : undefined} />
        {ai ? <span id="own-q-h" className="text-xs text-muted">{t("app.own.question_hint")}</span> : null}
      </div>
      <div className="field">
        <label htmlFor="own-n">{t("app.own.notes")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <textarea id="own-n" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={2000} value={note} placeholder={t("app.own.notes_placeholder")} onChange={(e) => setNote(e.target.value)} />
      </div>

      {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
      <button type="submit" className="btn-primary lg:self-start" disabled={busy}>{busy ? t(ai ? "app.ask.paying" : "app.own.saving") : ai ? t("app.own.save_pay", { price: priceText }) : t("app.own.save")}</button>
      {ai ? <p className="-mt-2 m-0 text-xs leading-relaxed text-muted">{t("app.own.pay_note")}</p> : null}

      <CardChooser
        open={target !== null}
        context={target === null ? "" : label(target)}
        only={target === null ? null : slots[target]!.kind === "major" ? "major" : slots[target]!.kind === "minor" ? "minor" : null}
        initial={target === null ? null : cards[target] ?? null}
        taken={taken}
        deck={deck}
        onChoose={(p) => {
          setCards((cur) => cur.map((c, i) => (i === target ? p : c)));
          setTarget(null);
        }}
        onClose={() => setTarget(null)}
      />
    </form>
  );
}
