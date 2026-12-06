import type { AskOptions } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { inDeck, type DeckId } from "@astro/cards";
import { useState } from "react";
import { CardChooser, type CardPick } from "@/components/reader-log/CardChooser";
import { DeckRow } from "@/components/reader-log/DeckRow";
import { postJson } from "@/lib/client";
import { deckCardName } from "@/lib/deck";
import { useData } from "../data";
import { go } from "../nav";
import { useSession, useTitle } from "../session";
import { checkoutUrl, Choice } from "./Ask";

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
  const last = useData<{ deck: DeckId }>("/api/log-deck").data?.deck;
  const [picked, setPicked] = useState<DeckId | null>(null);
  const deck = picked ?? last ?? "astro";
  const slots = slotsFor(spread);
  const nameOf = (id: string) => deckCardName(t, t.locale, deck, id);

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
    setBusy(true);
    setError(null);
    const res = await postJson<{ id: string }>("/api/own", {
      spread,
      deck,
      positions: cards.map((c) => ({ card: c!.id, reversed: c!.reversed })),
      ...(question.trim() ? { question: question.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {})
    });
    if (res.ok && typeof res.data.id === "string") {
      const id = res.data.id;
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
    setError(t(code === "own_limit" ? "app.own.limit" : code === "bad_cards" ? "app.own.invalid" : code === "bad_question" || code === "bad_note" ? "app.own.bad_text" : "app.common.went_wrong"));
  }

  return (
    <form data-page onSubmit={save} noValidate className="flex max-w-[720px] flex-col gap-[18px]">
      <header className="flex flex-col gap-1.5">
        <h1 className="m-0 font-display text-[clamp(1.875rem,7vw,2.5rem)] font-medium leading-tight">{t("app.own.log_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.own.log_lede")}</p>
      </header>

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
        <div className={`grid gap-2 ${spread === "one" ? "grid-cols-[minmax(0,140px)]" : "grid-cols-3 lg:max-w-[480px]"}`}>
          {spread === "three" ? POS.map((p) => <span key={p} className="text-center text-xs text-muted">{t(p)}</span>) : null}
          {/* Majors on the top row, Minors underneath, each under its position. */}
          {(spread === "one" ? [0] : [0, 2, 4, 1, 3, 5]).map((i) => {
            const c = cards[i];
            const s = slots[i]!;
            return (
              <button key={i} type="button" onClick={() => setTarget(i)} aria-label={`${label(i)}${c ? `, ${nameOf(c.id)}${c.reversed ? `, ${t("app.card.reversed")}` : ""}` : ""}`} className={`flex h-24 flex-col items-center justify-center gap-1 rounded-[10px] border p-1 text-center text-xs ${c ? "border-accent bg-[linear-gradient(180deg,#16203A,#0E1424)] text-moon" : "border-dashed border-accent/45 bg-ink text-haze"}`}>
                {c ? (
                  <>
                    <span className="font-display text-[15px] leading-tight">{nameOf(c.id)}</span>
                    {c.reversed ? <span className="text-[10px] text-haze">{t("app.card.reversed")}</span> : null}
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="text-lg text-accent">+</span>
                    {t(s.kind === "major" ? "app.own.choose_major" : s.kind === "minor" ? "app.own.choose_minor" : "app.own.choose_card")}
                  </>
                )}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-muted">{t("app.own.slot_hint")}</span>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2.5 p-0 text-sm font-medium text-haze">{t("app.ask.who_label")}</legend>
        <div className="grid gap-2.5 lg:grid-cols-2">
          <Choice name="reader" compact on={!ai} onSelect={() => setReader("self")} title={t("app.own.who_self")}>
            <span className="text-sm leading-relaxed text-haze">{t("app.own.who_self_body")}</span>
          </Choice>
          <Choice name="reader" compact on={ai} disabled={!aiOpen} onSelect={() => setReader("ai")} title={t("app.own.who_ai")} aside={aiOpen ? priceText : options?.state === "limit" ? t("app.own.who_limit") : options ? t("app.ask.soon") : undefined}>
            <span className="text-sm leading-relaxed text-haze">{aiOpen || !options ? t("app.own.who_ai_body") : options.state === "limit" ? t("app.own.ai_limit", { n: String(options.limit) }) : t("app.own.who_soon_body")}</span>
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
