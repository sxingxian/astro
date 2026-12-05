import { cardName } from "@astro/cards";
import { useState } from "react";
import { CardChooser, type CardPick } from "@/components/reader-log/CardChooser";
import { postJson } from "@/lib/client";
import { go } from "../nav";
import { useSession, useTitle } from "../session";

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
  const slots = slotsFor(spread);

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
      positions: cards.map((c) => ({ card: c!.id, reversed: c!.reversed })),
      ...(question.trim() ? { question: question.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {})
    });
    setBusy(false);
    if (res.ok && typeof res.data.id === "string") return go(`/own/${res.data.id}`, { replace: true });
    const code = (res.data as { error?: string }).error;
    setError(t(code === "own_limit" ? "app.own.limit" : code === "bad_cards" ? "app.own.invalid" : code === "bad_question" || code === "bad_note" ? "app.own.bad_text" : "app.common.went_wrong"));
  }

  return (
    <form data-page onSubmit={save} noValidate className="flex max-w-[720px] flex-col gap-[18px]">
      <header className="flex flex-col gap-1.5">
        <h1 className="m-0 font-display text-[clamp(1.875rem,7vw,2.5rem)] font-medium leading-tight">{t("app.own.log_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.own.log_lede")}</p>
      </header>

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
              <button key={i} type="button" onClick={() => setTarget(i)} aria-label={`${label(i)}${c ? `, ${cardName(c.id, t.locale)}${c.reversed ? `, ${t("app.card.reversed")}` : ""}` : ""}`} className={`flex h-24 flex-col items-center justify-center gap-1 rounded-[10px] border p-1 text-center text-xs ${c ? "border-accent bg-[linear-gradient(180deg,#16203A,#0E1424)] text-moon" : "border-dashed border-accent/45 bg-ink text-haze"}`}>
                {c ? (
                  <>
                    <span className="font-display text-[15px] leading-tight">{cardName(c.id, t.locale)}</span>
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

      <div className="field">
        <label htmlFor="own-q">{t("app.ask.question_label")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <input id="own-q" className="input" maxLength={280} value={question} onChange={(e) => setQuestion(e.target.value)} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="own-n">{t("app.own.notes")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
        <textarea id="own-n" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={2000} value={note} placeholder={t("app.own.notes_placeholder")} onChange={(e) => setNote(e.target.value)} />
      </div>

      {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
      <button type="submit" className="btn-primary lg:self-start" disabled={busy}>{busy ? t("app.own.saving") : t("app.own.save")}</button>

      <CardChooser
        open={target !== null}
        context={target === null ? "" : label(target)}
        only={target === null ? null : slots[target]!.kind === "major" ? "major" : slots[target]!.kind === "minor" ? "minor" : null}
        initial={target === null ? null : cards[target] ?? null}
        taken={taken}
        onChoose={(p) => {
          setCards((cur) => cur.map((c, i) => (i === target ? p : c)));
          setTarget(null);
        }}
        onClose={() => setTarget(null)}
      />
    </form>
  );
}
