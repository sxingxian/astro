import type { AskOptions } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { postJson } from "@/lib/client";
import { useState, type ReactNode } from "react";
import { useData } from "../data";
import { go } from "../nav";
import { checkoutUrl, Choice } from "../routes/Ask";
import type { T } from "../session";

export type LogWay = "tarot" | "oracle" | "both";

/** Log a draw's way to read (spec 2026-12-20 §8, board W7), the same three as Today's switch. */
export function WaySwitch({ t, value, onChange }: { t: T; value: LogWay; onChange: (w: LogWay) => void }) {
  return (
    <div role="radiogroup" aria-label={t("app.read.label")} data-testid="log-way" className="grid grid-cols-[1fr_1fr_1.35fr] gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-md">
      {(["tarot", "oracle", "both"] as const).map((w) => (
        <button key={w} type="button" role="radio" aria-checked={value === w} onClick={() => onChange(w)} className={`min-h-11 rounded-full px-1.5 text-sm font-medium ${value === w ? "bg-[#16203A] text-moon" : "text-haze"}`}>
          {t(`app.read.${w}`)}
        </button>
      ))}
    </div>
  );
}

type Card = { cardName: string; message: string; words: boolean };
const blank = (): Card => ({ cardName: "", message: "", words: false });

/**
 * Logging a draw from the person's own oracle deck: the deck's name, 1–3 typed cards with their own words, a question
 * and a note. Saved to the Journal; never a daily draw, never checkable. Astro adds no meaning to the cards. Who reads
 * it (spec 2026-12-20 §8): the person, free, or an AI reading at the price for one card (1 card) or three (2–3).
 */
export function OracleLog({ t, header, deckName: lastDeck }: { t: T; header: ReactNode; deckName: string | null }) {
  const [deckName, setDeckName] = useState<string | null>(null);
  const [cards, setCards] = useState<Card[]>([blank()]);
  const [question, setQuestion] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deck = deckName ?? lastDeck ?? "";
  const [reader, setReader] = useState<"self" | "ai">("self");
  const options = useData<AskOptions>("/api/own/options").data;
  const price = options?.prices[cards.length > 1 ? "three" : "one"] ?? null;
  const aiOpen = options?.state === "open" && price !== null;
  const ai = reader === "ai" && aiOpen;
  const priceText = price === null || !options ? "" : formatMoney(price, options.currency);

  const setCount = (n: number) => setCards((cur) => Array.from({ length: n }, (_, i) => cur[i] ?? blank()));
  const change = (i: number, patch: Partial<Card>) => setCards((cur) => cur.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (cards.some((c) => !c.cardName.trim() || c.cardName.trim().length > 60 || c.message.trim().length > 280)) return setError(t("app.own.oracle_invalid"));
    setBusy(true);
    setError(null);
    const res = await postJson<{ id: string }>("/api/own/oracle", {
      ...(deck.trim() ? { deckName: deck.trim() } : {}),
      cards: cards.map((c) => ({ cardName: c.cardName.trim(), ...(c.message.trim() ? { message: c.message.trim() } : {}) })),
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
    setError(t(code === "own_limit" ? "app.own.limit" : code === "bad_cards" ? "app.own.oracle_invalid" : code === "bad_question" || code === "bad_note" ? "app.own.bad_text" : "app.common.went_wrong"));
  }

  return (
    <form data-page onSubmit={save} noValidate data-testid="oracle-log" className="flex page-narrow flex-col gap-[18px]">
      {header}
      <div className="field">
        <label htmlFor="ol-deck">{t("app.own.oracle_deck")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <input id="ol-deck" className="input" maxLength={60} value={deck} onChange={(e) => setDeckName(e.target.value)} autoComplete="off" />
      </div>
      <div className="flex flex-col gap-2">
        <span id="ol-count" className="text-sm font-medium text-haze">{t("app.own.oracle_count")}</span>
        <div role="radiogroup" aria-labelledby="ol-count" className="grid grid-cols-3 gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-sm">
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={cards.length === n} onClick={() => setCount(n)} className={`min-h-11 rounded-full text-sm font-medium ${cards.length === n ? "bg-[#16203A] text-moon" : "text-haze"}`}>
              {n === 1 ? t("app.own.oracle_n_one") : t("app.own.oracle_n", { n: String(n) })}
            </button>
          ))}
        </div>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {cards.map((c, i) => (
          <li key={i} className="flex items-start gap-3">
            <span aria-hidden="true" className="oracle-back mt-7 flex h-[46px] w-[30px] flex-none items-center justify-center rounded-md font-mono text-[10px] text-gold">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <label htmlFor={`ol-card-${i}`} className="text-sm font-medium text-haze">{t("app.own.oracle_card", { n: String(i + 1) })}</label>
              <input id={`ol-card-${i}`} className="input" maxLength={60} value={c.cardName} placeholder={t("app.own.oracle_card_hint")} onChange={(e) => change(i, { cardName: e.target.value })} autoComplete="off" />
              {c.words ? (
                <>
                  <label htmlFor={`ol-words-${i}`} className="text-sm font-medium text-haze">{t("app.own.oracle_words")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
                  <textarea id={`ol-words-${i}`} className="input min-h-[64px] resize-none py-2.5" rows={2} maxLength={280} value={c.message} onChange={(e) => change(i, { message: e.target.value })} />
                </>
              ) : (
                <button type="button" onClick={() => change(i, { words: true })} className="min-h-11 self-start border-0 bg-transparent p-0 text-sm text-accent">{t("app.own.oracle_add_words")}</button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-2.5 p-0 text-sm font-medium text-haze">{t("app.ask.who_label")}</legend>
        <div className="grid grid-cols-2 gap-2">
          <Choice name="ol-reader" compact on={!ai} onSelect={() => setReader("self")} title={t("app.own.who_self")} aside={t("app.own.who_self_body")} />
          <Choice name="ol-reader" compact on={ai} disabled={!aiOpen} onSelect={() => setReader("ai")} title={t("app.own.who_ai")} aside={aiOpen ? priceText : options?.state === "limit" ? t("app.own.who_limit") : options ? t("app.ask.soon") : undefined}>
            {aiOpen ? <span className="text-sm text-haze">{t("app.own.oracle_who_ai")}</span> : null}
          </Choice>
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="ol-q">{t("app.ask.question_label")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <input id="ol-q" className="input" maxLength={280} value={question} onChange={(e) => setQuestion(e.target.value)} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="ol-n">{t("app.own.notes")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <textarea id="ol-n" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={2000} value={note} placeholder={t("app.own.notes_placeholder")} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
      <button type="submit" className="btn-primary lg:self-start" disabled={busy}>{busy ? t(ai ? "app.ask.paying" : "app.own.saving") : ai ? t("app.own.save_pay", { price: priceText }) : t("app.own.save")}</button>
      {ai ? <p className="-mt-2 m-0 text-xs leading-relaxed text-muted">{t("app.own.pay_note")}</p> : null}
      <p className="-mt-2 m-0 text-xs leading-relaxed text-muted">{t("app.own.oracle_note")}</p>
    </form>
  );
}
