"use client";

import { getCard, inDeck, type DeckId } from "@astro/cards";
import { CardFace } from "@astro/ui";
import { useState } from "react";
import { FormError } from "../AuthShell";
import { DatePicker } from "../DatePicker";
import { useLocale, useT } from "../CopyProvider";
import { CardChooser, type CardPick } from "./CardChooser";
import { DeckRow } from "./DeckRow";
import { postJson } from "@/lib/client";
import { deckCardName, deckFace } from "@/lib/deck";
import { go } from "@/lib/go";
import { earliest } from "@/lib/date-field";
import { typedCardBody, typedCardOk, TypedCardFields, type TypedCard } from "../guidance/GuidanceFields";

type Pick = CardPick | null;
interface Position { label: string; card: Pick; clarifier: Pick }
interface Extra { card: Pick; attachedTo: number | null }
export interface LogFormValue {
  id?: string;
  readOn: string;
  place: "in_person" | "online" | "event";
  name: string;
  question: string;
  notes: string;
  consent: boolean;
  spread: "one" | "three_any" | "three_pairs";
  /** The physical deck; unset on a new entry until chosen, when the form starts on the deck last logged with. */
  deck?: DeckId;
  positions: Position[];
  extras: Extra[];
  /** An oracle card from the reader's own deck, in their words (guidance card, spec 2026-12-09 §6.7). */
  guidance?: TypedCard | null;
}
type Target = { kind: "card" | "clarifier" | "extra"; index: number };

const PLACES = ["in_person", "online", "event"] as const;
const SPREADS = [["one", "app.log.spread_one"], ["three_any", "app.log.spread_three"], ["three_pairs", "app.log.spread_pairs"]] as const;

/** Recording or editing one outside reading (mockup "Record a reading", 5 Dec). `today` is the reader's own day. */
export function LogForm({ initial, today, lastDeck }: { initial: LogFormValue; today: string; lastDeck?: DeckId }) {
  const t = useT();
  const locale = useLocale();
  const [v, setV] = useState(initial);
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cleared, setCleared] = useState(false);
  const deck = v.deck ?? lastDeck ?? "astro";
  const three = v.spread !== "one";
  const pairs = v.spread === "three_pairs";
  const defaults = [t("app.log.pos_past"), t("app.log.pos_present"), t("app.log.pos_future")];

  const set = (patch: Partial<LogFormValue>) => setV((cur) => ({ ...cur, ...patch }));
  function pickDeck(d: DeckId) {
    // Keep every card the new deck also has; only the extras go when switching back to Astro's deck.
    const keep = (c: Pick) => (c && inDeck(d, c.id) ? c : null);
    setCleared([...v.positions.flatMap((p) => [p.card, p.clarifier]), ...v.extras.map((e) => e.card)].some((c) => c && !inDeck(d, c.id)));
    set({ deck: d, positions: v.positions.map((p) => ({ ...p, card: keep(p.card), clarifier: keep(p.clarifier) })), extras: v.extras.map((e) => ({ ...e, card: keep(e.card) })) });
  }
  function setSpread(spread: LogFormValue["spread"]) {
    const n = spread === "one" ? 1 : 3;
    const positions = Array.from({ length: n }, (_, i): Position => {
      const old = v.positions[i];
      // Keep names the reader typed while the number of positions stays the same; otherwise use the defaults.
      const label = v.positions.length === n && old ? old.label : n === 1 ? t("app.log.pos_card") : defaults[i]!;
      const keep = (c: Pick, arcana: "major" | "minor") => (c && (spread !== "three_pairs" || getCard(c.id).arcana === arcana) ? c : null);
      return { label, card: keep(old?.card ?? null, "major"), clarifier: spread === "three_pairs" ? keep(old?.clarifier ?? null, "minor") : null };
    });
    set({ spread, positions, extras: v.extras.map((e) => ({ ...e, attachedTo: e.attachedTo !== null && e.attachedTo < n ? e.attachedTo : null })) });
  }

  const current = (x: Target | null): Pick => (!x ? null : x.kind === "extra" ? v.extras[x.index]?.card ?? null : v.positions[x.index]?.[x.kind] ?? null);
  // Cards already in this reading, except the one being changed: a deck holds each card once.
  const taken = new Set([...v.positions.flatMap((p) => [p.card, p.clarifier]), ...v.extras.map((e) => e.card)].filter((c): c is CardPick => Boolean(c) && c!.id !== current(target)?.id).map((c) => c.id));

  function choose(p: CardPick) {
    if (!target) return;
    if (target.kind === "extra") set({ extras: v.extras.map((e, i) => (i === target.index ? { ...e, card: p } : e)) });
    else set({ positions: v.positions.map((pos, i) => (i === target.index ? { ...pos, [target.kind]: p } : pos)) });
    setTarget(null);
  }

  const cardText = (c: Pick) => (c ? `${deckCardName(t, locale, deck, c.id)}${c.reversed ? ` · ${t("app.log.reversed")}` : ""}` : t("app.log.choose"));
  const contextFor = (x: Target | null) => {
    if (!x) return "";
    if (x.kind === "extra") return t("app.log.extras");
    const label = v.positions[x.index]?.label ?? "";
    return `${label} · ${x.kind === "clarifier" ? t("app.log.slot_minor") : pairs ? t("app.log.slot_major") : t("app.log.slot_card")}`;
  };

  /** A card-shaped slot: a dashed outline with a plus until a card is chosen, then that card's face. */
  function slot(x: Target, small = false) {
    const c = current(x);
    // Small phones get smaller slots so a pair still fits a third of the width.
    const box = small ? "h-[49px] w-[30px] min-[420px]:h-[64px] min-[420px]:w-[40px]" : "h-[69px] w-[42px] min-[420px]:h-[84px] min-[420px]:w-[52px]";
    return (
      <button key={`${x.kind}-${x.index}`} type="button" onClick={() => setTarget(x)} aria-label={`${contextFor(x)}: ${cardText(c)}`} className={`relative flex-none overflow-hidden rounded-md ${box} ${c ? "" : "flex items-center justify-center border border-dashed border-accent/55 text-accent"}`}>
        {c ? (
          <span aria-hidden="true" className={`absolute left-0 top-0 origin-top-left ${small ? "scale-[0.326] min-[420px]:scale-[0.435]" : "scale-[0.457] min-[420px]:scale-[0.565]"}`}><CardFace locale={locale} id={c.id} size="sm" reversed={c.reversed} deck={deckFace(t, deck, c.id)} /></span>
        ) : (
          <svg width={small ? 14 : 18} height={small ? 14 : 18} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        )}
      </button>
    );
  }
  const names = (...cs: Pick[]) => cs.filter(Boolean).map((c) => cardText(c)).join(" + ");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (v.positions.some((p) => !p.card || (pairs && !p.clarifier)) || v.extras.some((x) => !x.card) || !v.consent) return setError(t("app.log.invalid"));
    if (v.guidance && !typedCardOk(v.guidance)) return setError(t("app.guidance.log_bad"));
    setBusy(true);
    setError(null);
    const body = {
      readOn: v.readOn,
      place: v.place,
      name: v.name,
      question: v.question,
      notes: v.notes,
      consent: v.consent,
      spread: v.spread,
      deck,
      cards: { positions: v.positions.map((p) => ({ label: p.label, card: p.card, ...(pairs ? { clarifier: p.clarifier } : {}) })), extras: v.extras },
      guidance: v.guidance ? typedCardBody(v.guidance) : null
    };
    const res = v.id ? await postJson(`/api/reader/log/${v.id}`, body, {}, "PUT") : await postJson("/api/reader/log", body);
    setBusy(false);
    if (res.ok) return go("/desk/log", { replace: true });
    setError(t(res.status === 422 ? "app.guidance.log_bad" : res.status === 400 ? "app.log.invalid" : "app.common.went_wrong"));
  }

  async function remove() {
    setBusy(true);
    const res = await postJson(`/api/reader/log/${v.id}`, {}, {}, "DELETE");
    setBusy(false);
    if (res.ok) return go("/desk/log", { replace: true });
    setError(t("app.common.went_wrong"));
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-[18px]" noValidate>
      <DeckRow value={deck} onChange={pickDeck} />
      {cleared ? <p role="status" className="-mt-2 m-0 text-xs text-muted">{t("app.deck.cleared")}</p> : null}
      <div className="flex flex-col gap-[18px] lg:grid lg:grid-cols-3 lg:items-start lg:gap-4">
        <div className="field">
          <label htmlFor="log-name">{t("app.log.name")}</label>
          <input id="log-name" className="input" value={v.name} maxLength={60} required autoComplete="off" placeholder={t("app.log.name_hint")} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="grid gap-[18px] min-[380px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] min-[380px]:gap-2.5 lg:contents">
          <DatePicker id="log-date" label={t("app.log.date")} value={v.readOn} onChange={(readOn) => set({ readOn })} min={earliest(today, initial.readOn)} max={today} locale={locale} labels={{ prev: t("app.log.date_prev"), next: t("app.log.date_next"), today: t("app.log.date_today"), yesterday: t("app.log.date_yesterday") }} />
          <div className="field min-w-0">
            <label htmlFor="log-where">{t("app.log.where")}</label>
            <select id="log-where" className="input" value={v.place} onChange={(e) => set({ place: e.target.value as LogFormValue["place"] })}>
              {PLACES.map((p) => <option key={p} value={p}>{t(`app.log.place_${p}`)}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="log-question">{t("app.log.question")}</label>
        <input id="log-question" className="input" maxLength={280} value={v.question} onChange={(e) => set({ question: e.target.value })} />
      </div>

      <div className="flex flex-col gap-2">
        <span id="log-spread" className="text-sm text-haze">{t("app.log.spread")}</span>
        <div role="radiogroup" aria-labelledby="log-spread" className="flex gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-[460px]">
          {SPREADS.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={v.spread === k} onClick={() => setSpread(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-full px-1 text-[13px] min-[400px]:text-sm ${v.spread === k ? "bg-accent font-semibold text-night" : "text-haze"}`}>{t(label)}</button>
          ))}
        </div>
        {pairs ? <p className="m-0 text-xs text-muted">{t("app.log.layout_pairs_hint")}</p> : null}
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="mb-2 p-0 text-sm text-haze">{t("app.log.cards")}</legend>
        <div className={`grid gap-2.5 ${three ? "grid-cols-3" : "grid-cols-1 min-[420px]:max-w-[220px]"}`}>
          {v.positions.map((p, i) => (
            <div key={i} className="flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-accent/15 px-1 py-3">
              <label className="flex w-full min-w-0 items-center justify-center gap-1">
                <span className="sr-only">{t("app.log.position_name")}</span>
                <input className="w-full min-w-0 truncate border-0 border-b border-dashed border-transparent bg-transparent p-0 text-center text-sm text-moon focus:border-accent focus:outline-none" value={p.label} maxLength={30} onChange={(e) => set({ positions: v.positions.map((q, j) => (j === i ? { ...q, label: e.target.value } : q)) })} />
                <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" className="flex-none text-muted"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
              </label>
              <div className="flex items-end gap-1 min-[420px]:gap-1.5">
                {slot({ kind: "card", index: i })}
                {pairs ? slot({ kind: "clarifier", index: i }, true) : null}
              </div>
              <span className="line-clamp-2 min-h-[2.5em] w-full text-center text-[11px] leading-tight text-haze">{names(p.card, p.clarifier)}</span>
            </div>
          ))}
        </div>
        {v.extras.map((x, i) => (
          <div key={i} className="flex items-center gap-3 rounded-2xl border border-accent/15 p-2.5">
            {slot({ kind: "extra", index: i }, true)}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="truncate text-sm">{x.card ? cardText(x.card) : t("app.log.choose")}</span>
              <label className="flex items-center gap-2 text-xs text-muted">
                {t("app.log.extra_with")}
                <select className="input min-h-9 min-w-0 flex-1 text-sm" value={x.attachedTo === null ? "" : String(x.attachedTo)} onChange={(e) => set({ extras: v.extras.map((y, j) => (j === i ? { ...y, attachedTo: e.target.value === "" ? null : Number(e.target.value) } : y)) })}>
                  <option value="">{t("app.log.extra_whole")}</option>
                  {v.positions.map((p, j) => <option key={j} value={j}>{p.label}</option>)}
                </select>
              </label>
            </div>
            <button type="button" aria-label={t("app.log.remove_extra")} onClick={() => set({ extras: v.extras.filter((_, j) => j !== i) })} className="flex size-11 flex-none items-center justify-center rounded-xl text-muted">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
          </div>
        ))}
        {v.extras.length < 6 ? (
          <button type="button" onClick={() => (set({ extras: [...v.extras, { card: null, attachedTo: null }] }), setTarget({ kind: "extra", index: v.extras.length }))} className="flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-accent">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            {t("app.log.add_extra")}
          </button>
        ) : null}
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0" data-testid="log-oracle">
        <legend className="mb-1 p-0 text-sm font-medium text-haze">{t("app.guidance.reader_label")}</legend>
        {v.guidance ? (
          <>
            <TypedCardFields value={v.guidance} onChange={(guidance) => set({ guidance })} idPrefix="log-g" />
            <button type="button" onClick={() => set({ guidance: null })} className="flex min-h-11 items-center self-start text-sm text-muted">{t("app.guidance.reader_remove")}</button>
          </>
        ) : (
          <button type="button" onClick={() => set({ guidance: { role: "advice", deckName: "", cardName: "", message: "" } })} className="flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-accent">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            {t("app.guidance.reader_add")}
          </button>
        )}
      </fieldset>

      <div className="field">
        <label htmlFor="log-notes">{t("app.log.notes")}</label>
        <textarea id="log-notes" className="input min-h-[110px] py-2.5" rows={4} maxLength={4000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} />
      </div>
      <label className="flex items-start gap-3 text-sm leading-snug text-haze">
        <input type="checkbox" checked={v.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-px size-5 flex-none accent-accent" />
        {t("app.log.consent")}
      </label>
      <FormError message={error} />
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? t("app.log.saving") : t("app.log.save")}</button>
      {v.id ? (
        confirmDelete ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-sm text-haze">{t("app.log.delete_warning")}</p>
            <div className="flex gap-3">
              <button type="button" className="btn-primary flex-1 bg-error" disabled={busy} onClick={remove}>{t("app.log.delete_confirm")}</button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>{t("app.account.cancel")}</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn-ghost border-error/60 text-error" onClick={() => setConfirmDelete(true)}>{t("app.log.delete")}</button>
        )
      ) : null}
      <CardChooser
        open={target !== null}
        context={contextFor(target)}
        only={pairs && target?.kind === "card" ? "major" : pairs && target?.kind === "clarifier" ? "minor" : null}
        initial={current(target)}
        taken={taken}
        deck={deck}
        onChoose={choose}
        onClose={() => setTarget(null)}
      />
    </form>
  );
}
