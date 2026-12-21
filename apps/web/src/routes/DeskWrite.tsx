import { inDeck, type DeckId } from "@astro/cards";
import type { DeskRequest } from "@astro/app-core/paid/reader/desk";
import type { DrawnForPrompt } from "@astro/app-core/paid/prompts";
import { CardChooser, type CardPick } from "@/components/reader-log/CardChooser";
import { DeckRow } from "@/components/reader-log/DeckRow";
import { postJson } from "@/lib/client";
import { deckCardName } from "@/lib/deck";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { api } from "../api";
import { Failed, Loading, useData } from "../data";
import { go } from "../nav";
import { useSession, useTitle } from "../session";
import { cardKeywords, oracleName, type GuidanceRole, type GuidanceSeal } from "@astro/cards";
import { SpreadNotes } from "../reading/SpreadNotes";
import { useOracle } from "../oracle";
import { spreadOf, timeLeft } from "./Desk";

type T = ReturnType<typeof useSession>["t"];
type Draft = { paragraphs: string[]; closing: string };
const SAVE_EVERY_MS = 5_000;
const POSITIONS = ["app.draw.past", "app.draw.present", "app.draw.future"] as const;
const ORACLE_THREE = ["app.oracle.keep", "app.oracle.release", "app.oracle.embrace"] as const;
// A Zi Wei request's chart and birth details: its own chunk (it brings the chart engine), loaded only for Zi Wei.
const DeskZiwei = lazy(() => import("../ziwei/DeskZiwei"));

/** One request on the reader's Desk: offered, cards to draw, writing, being checked, or the follow-up (R4c, R5). */
export default function DeskWritePage() {
  const { t } = useSession();
  useTitle(t("app.desk.write_meta"));
  const { id = "" } = useParams();
  const path = `/api/desk/${encodeURIComponent(id)}`;
  const { data, error } = useData<DeskRequest>(path);
  const [live, setLive] = useState<DeskRequest | null>(null);
  const view = live ?? data;
  const reload = () => api<DeskRequest>(path).then(setLive, () => go("/desk", { replace: true }));
  if (error?.status === 404) {
    go("/desk", { replace: true });
    return <Loading />;
  }
  if (error) return <Failed error={error} />;
  if (!view) return <Loading />;

  return (
    <div data-page className="flex flex-col gap-5">
      {view.holdUntil ? <span className="text-xs font-semibold text-[#E8A87C]">{t("app.desk.hold_ends", { time: timeLeft(view.holdUntil) })}</span> : null}
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow">{view.ziwei ? `${view.ziwei.number} · 紫微斗数` : `${view.firstName} · ${spreadOf(t, view.spread ?? "one", view.oracle)}`}</span>
        <h1 className="m-0 font-display text-[26px] font-medium leading-tight lg:text-4xl">{view.question ? `“${view.question}”` : view.ziwei ? t(`app.chart.ask_name_${view.ziwei.scope}`) : ""}</h1>
      </div>
      {view.ziwei ? (
        <Suspense fallback={<Loading />}>
          <DeskZiwei z={view.ziwei} />
        </Suspense>
      ) : null}
      {view.guidance && (view.status === "offered" || view.status === "reader_picking") ? <DeskGuidance view={view} /> : null}
      {view.status === "offered" ? <Offered view={view} onDone={reload} /> : null}
      {view.status === "reader_picking" ? <Draw view={view} onDone={reload} /> : null}
      {view.status === "claimed" ? <Write view={view} onSent={reload} /> : null}
      {view.status === "checking" ? <p role="status" className="m-0 panel p-4 text-sm leading-relaxed">{t("app.desk.sent_checking")}</p> : null}
      {view.status === "follow_up" ? <Answer view={view} onSent={reload} /> : null}
    </div>
  );
}

function Offered({ view, onDone }: { view: DeskRequest; onDone: () => void }) {
  const { t } = useSession();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function act(verb: "accept" | "pass") {
    setBusy(true);
    const res = await postJson(`/api/desk/${encodeURIComponent(view.id)}/${verb}`, {});
    setBusy(false);
    if (res.ok) return verb === "accept" ? onDone() : go("/desk", { replace: true });
    setNote(res.status === 409 ? t("app.desk.taken") : t("app.common.went_wrong"));
  }
  return (
    <section className="panel flex flex-col gap-3 border-accent p-5">
      <span className="text-sm text-haze">{t("app.desk.offered_note")}</span>
      <span className="text-sm font-semibold text-[#E8A87C]">{t("app.desk.accept_within", { time: timeLeft(view.offerUntil) })}</span>
      {note ? <p role="alert" className="m-0 text-sm text-error">{note}</p> : null}
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void act("accept")}>{t("app.desk.accept")}</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => void act("pass")}>{t("app.desk.pass")}</button>
      </div>
    </section>
  );
}

/** Drawing for the person (R4b, R4c): Astro's sealed deck, or the reader's own deck recorded card by card. */
function Draw({ view, onDone }: { view: DeskRequest; onDone: () => void }) {
  const { t } = useSession();
  const started = view.deck.some((d) => d.picks.length > 0);
  const [from, setFrom] = useState<"sealed" | "own">("sealed");
  // Three pairs: Major, clarifier, Major, clarifier, Major, clarifier. One card: any card.
  const slots: ("major" | "minor" | null)[] = view.spread === "one" ? [null] : ["major", "minor", "major", "minor", "major", "minor"];
  const [cards, setCards] = useState<(CardPick | null)[]>(slots.map(() => null));
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The physical deck: the one this reader last logged with, until they pick one here.
  const last = useData<{ deck: DeckId }>(from === "own" ? "/api/log-deck" : null).data?.deck;
  const [picked, setPicked] = useState<DeckId | null>(null);
  const deck = picked ?? last ?? "astro";
  const [cleared, setCleared] = useState(false);
  function pickDeck(d: DeckId) {
    setPicked(d);
    setCleared(cards.some((c) => c && !inDeck(d, c.id)));
    setCards((cs) => cs.map((c) => (c && inDeck(d, c.id) ? c : null)));
  }
  const taken = new Set(cards.filter((c, i): c is CardPick => c !== null && i !== open).map((c) => c.id));
  async function useCards() {
    if (cards.some((c) => !c)) return;
    setBusy(true);
    setFailed(false);
    const res = await postJson(`/api/desk/${encodeURIComponent(view.id)}/own-deck`, { deck, positions: cards.map((c) => ({ card: c!.id, reversed: c!.reversed })) });
    setBusy(false);
    if (res.ok) return onDone();
    setFailed(true);
  }
  const slotLabel = (i: number) => (slots[i] === null ? t("app.desk.own_card") : slots[i] === "major" ? t("app.desk.own_major") : t("app.desk.own_clarifier"));
  const emptyLabel = (i: number) => (slots[i] === null ? t("app.desk.choose_any") : slots[i] === "major" ? t("app.desk.choose_major") : t("app.desk.choose_minor"));
  return (
    <section aria-labelledby="draw-h" className="flex max-w-xl flex-col gap-4">
      <h2 id="draw-h" className="m-0 font-display text-2xl font-medium">{t("app.desk.draw_title", { name: view.firstName })}</h2>
      {started ? null : (
        <div role="radiogroup" aria-label={t("app.desk.draw_from")} className="grid grid-cols-2 gap-1 rounded-full border border-accent/20 bg-night p-1">
          {(["sealed", "own"] as const).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={from === f} onClick={() => setFrom(f)} className={`min-h-11 rounded-full text-sm ${from === f ? "bg-[#16203A] font-semibold text-moon" : "text-haze"}`}>
              {f === "sealed" ? t("app.desk.sealed") : t("app.desk.own")}
            </button>
          ))}
        </div>
      )}
      {from === "sealed" || started ? (
        <div className="panel flex flex-col gap-3 p-5">
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.sealed_text")}</p>
          <div className="actions">
            <a className="btn-primary" href={`/desk/${view.id}/pick`}>{t("app.desk.sealed_open")}</a>
          </div>
        </div>
      ) : (
        <>
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.own_text")}</p>
          <DeckRow value={deck} onChange={pickDeck} />
          {cleared ? <p role="status" className="-mt-2 m-0 text-xs text-muted">{t("app.deck.cleared")}</p> : null}
          {(view.spread === "one" ? [[0]] : [[0, 1], [2, 3], [4, 5]]).map((group, g) => (
            <div key={g} className="flex flex-col gap-2">
              {view.spread === "three" ? <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.04em] font-mono text-muted">{t(POSITIONS[g]!)}</h3> : null}
              {group.map((i) => {
                const c = cards[i];
                return (
                  <button key={i} type="button" onClick={() => setOpen(i)} className={`flex min-h-14 items-center gap-3 rounded-[14px] border bg-ink px-3.5 py-2.5 text-left text-moon ${c ? "border-accent/25" : "border-dashed border-accent/40"}`}>
                    <span className="flex flex-1 flex-col gap-0.5">
                      <span className={c ? "font-semibold" : "font-semibold text-accent"}>{c ? deckCardName(t, t.locale, deck, c.id) : emptyLabel(i)}</span>
                      {c ? <span className={`text-xs ${c.reversed ? "text-[#E8A87C]" : "text-muted"}`}>{slotLabel(i)} · {c.reversed ? t("app.desk.reversed") : t("app.desk.upright")}</span> : null}
                    </span>
                    {c ? <span className="text-xs text-accent">{t("app.desk.change")}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
          <p className="m-0 flex gap-2.5 rounded-xl border border-accent/15 bg-ink px-3.5 py-3 text-xs leading-relaxed text-haze">{t("app.desk.own_note")}</p>
          {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.common.went_wrong")}</p> : null}
          <button type="button" className="btn-primary" disabled={busy || cards.some((c) => !c)} aria-busy={busy || undefined} onClick={() => void useCards()}>
            {t("app.desk.own_use")}
          </button>
          <span className="text-center text-xs text-muted">{t("app.desk.own_final")}</span>
          <CardChooser
            open={open !== null}
            context={open !== null ? slotLabel(open) : ""}
            only={open !== null ? slots[open]! : null}
            initial={open !== null ? cards[open]! : null}
            taken={taken}
            deck={deck}
            onChoose={(p) => (setCards((cs) => cs.map((c, i) => (i === open ? p : c))), setOpen(null))}
            onClose={() => setOpen(null)}
          />
        </>
      )}
      <Release view={view} />
    </section>
  );
}

/** An Oracle three position's name and line (Keep: what is already serving you). */
const ORACLE_POSITION = { keep: ["app.oracle.keep", "app.oracle.keep_lens"], release: ["app.oracle.release", "app.oracle.release_lens"], embrace: ["app.oracle.embrace", "app.oracle.embrace_lens"] } as const;
const positionLabel = (t: T, p: DrawnForPrompt["position"]) => {
  if (p === "keep" || p === "release" || p === "embrace") return `${t(ORACLE_POSITION[p][0])} · ${t(ORACLE_POSITION[p][1])}`;
  const i = ["past", "present", "future"].indexOf(p);
  return i >= 0 ? t(POSITIONS[i]!) : null;
};

/**
 * The cards with Astro's meanings; for Three pairs, grouped by position. An Oracle reading's (board W9): each card in
 * its position, "Drawn by Alex · Astro Oracle · upright", and Astro's message.
 */
function Cards({ cards, t, firstName }: { cards: DrawnForPrompt[]; t: T; firstName: string }) {
  const groups = cards.reduce<DrawnForPrompt[][]>((g, c) => {
    const last = g[g.length - 1];
    if (last && last[0]!.position === c.position && c.position !== "single") last.push(c);
    else g.push([c]);
    return g;
  }, []);
  return (
    <section aria-labelledby="cards-h" className="panel flex flex-col gap-3 p-4">
      <h2 id="cards-h" className="m-0 text-sm font-semibold text-haze">{t("app.desk.cards_title")}</h2>
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col gap-1.5 border-b border-accent/10 pb-3 last:border-0 last:pb-0">
          {g[0]!.position !== "single" ? <span className="text-[11px] font-semibold uppercase tracking-[0.04em] font-mono text-muted">{positionLabel(t, g[0]!.position)}</span> : null}
          {g.map((c) => (
            <p key={c.cardId} className="m-0 text-[13px] leading-relaxed text-haze">
              <strong className="text-moon">{c.name}</strong>
              {c.oracle ? <span className="block text-xs text-muted">{t("app.oracle.desk_drawn", { name: firstName })}</span> : c.orientation === "reversed" ? `, ${t("app.desk.reversed")}. ` : ". "}
              <span className="text-muted">{t(c.oracle ? "app.oracle.desk_message" : "app.desk.meaning")}:</span> {c.meaning}
            </p>
          ))}
        </div>
      ))}
    </section>
  );
}

/**
 * "Reading the spread" for the reader (professional reader plan, Part 1): the same notes as the free reading, marked as
 * a starting point. Tarot only; Three pairs' Majors come first, in position order, so the Major arc reads right.
 */
function DeskSpread({ cards, t }: { cards: DrawnForPrompt[]; t: T }) {
  if (cards.length < 3 || cards.some((c) => c.oracle)) return null;
  const pairs = cards.some((c) => c.role === "major");
  const ordered = pairs ? [...cards.filter((c) => c.role === "major"), ...cards.filter((c) => c.role !== "major")] : cards;
  const kw = (pos: string) => {
    const major = cards.find((c) => c.position === pos && c.role === "major");
    const word = major ? cardKeywords(major.cardId, t.locale ?? "en")[0] : "";
    return t.locale === "zh" ? word : word.toLowerCase();
  };
  const story = pairs ? t("app.spread.story_three", { past: kw("past"), present: kw("present"), future: kw("future") }) : null;
  return <SpreadNotes cards={ordered.map((c) => ({ cardId: c.cardId, reversed: c.orientation === "reversed" }))} mixed={!pairs} story={story} t={t} hint />;
}

/** The checkers' notes on a reply they sent back, or that the checks weren't available. */
function Notes({ view, t }: { view: DeskRequest; t: T }) {
  const n = view.checkNotes as { kind?: string; issues?: string[] } | null;
  if (n?.kind === "flagged")
    return (
      <div role="alert" className="flex flex-col gap-1.5 rounded-xl border border-[#E8A87C]/45 bg-[#E8A87C]/10 p-3.5">
        <span className="font-semibold text-[#E8A87C]">{t("app.desk.flagged_title")}</span>
        <ul className="m-0 flex flex-col gap-1 pl-4 text-[13px] leading-relaxed">
          {(n.issues ?? []).map((i, k) => (
            <li key={k}>{i}</li>
          ))}
        </ul>
        <span className="text-xs text-muted">{t("app.desk.flagged_hint")}</span>
      </div>
    );
  if (n?.kind === "no_service")
    return (
      <div role="status" className="flex flex-col gap-1.5 rounded-xl border border-accent/30 bg-accent/10 p-3.5">
        <span className="font-semibold">{t("app.desk.no_service_title")}</span>
        <span className="text-[13px] leading-relaxed text-haze">{view.locked ? t("app.desk.no_service_locked") : t("app.desk.no_service_text")}</span>
      </div>
    );
  return null;
}

/** Saves the draft at most every 5 seconds while the reader types. */
function useAutosave(url: string, draft: Draft, enabled: boolean) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const last = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    if (!enabled) return;
    const wait = Math.max(0, SAVE_EVERY_MS - (Date.now() - last.current));
    const timer = setTimeout(async () => {
      last.current = Date.now();
      setState("saving");
      const res = await postJson(url, draft, {}, "PUT");
      setState(res.ok ? "saved" : "failed");
    }, wait);
    return () => clearTimeout(timer);
  }, [url, draft, enabled]);
  return state;
}

function CheckBox({ view, check, setCheck, t }: { view: DeskRequest; check: boolean; setCheck: (v: boolean) => void; t: T }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2.5 rounded-[14px] border border-accent/20 p-3.5">
      <legend className="px-1.5 text-sm text-haze">{t("app.desk.before_send")}</legend>
      <label className="flex items-start gap-2.5 text-sm leading-snug">
        <input type="checkbox" className="mt-0.5 size-[18px] accent-[#8CB2FF]" checked={view.locked || check} disabled={view.locked} onChange={(e) => setCheck(e.target.checked)} />
        {view.locked ? t("app.desk.check_locked_label") : t("app.desk.check")}
      </label>
      <span className="text-xs leading-relaxed text-muted">{t("app.desk.no_contact")}</span>
    </fieldset>
  );
}

/** Writing the reply (R5): a paragraph per position, the closing line, autosaved; then sent, checked or not. */
/**
 * The person's guidance card on the Desk (board G14): the card they drew with Astro's message, and "Read it as:
 * Theme · Advice". The role is saved on each tap; only the reader holding the request can set it, until it's sent.
 */
function DeskGuidance({ view, role, onRole }: { view: DeskRequest; role?: GuidanceSeal | null; onRole?: (r: GuidanceRole) => void }) {
  const { t } = useSession();
  const g = view.guidance!;
  const oracle = useOracle(Boolean(g.cardId));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Two cards (Both, spec 2026-12-20 §6): Astro set the roles, the first drawn is the Theme, the second the Advice.
  const two = g.role === "both";
  async function choose(r: GuidanceRole) {
    if (!onRole || busy || r === role) return;
    setBusy(true);
    setFailed(false);
    const res = await postJson(`/api/desk/${encodeURIComponent(view.id)}/guidance`, { role: r }, {}, "PUT");
    setBusy(false);
    if (res.ok) onRole(r);
    else setFailed(true);
  }
  const note = role === "theme" ? t("app.guidance.desk_role_theme", { name: view.firstName }) : role === "advice" ? t("app.guidance.desk_role_advice", { name: view.firstName }) : t("app.guidance.desk_role_unset", { name: view.firstName });
  const card = (id: string | null | undefined, label?: string) => {
    if (!id) return <p className="m-0 text-sm text-haze">{t("app.guidance.desk_not_drawn", { name: view.firstName })}</p>;
    const m = oracle ? oracle.meaning(id) : null;
    return (
      <div className="flex gap-3.5">
        {oracle ? <oracle.Face id={id} size="sm" locale={t.locale} className="!h-[92px] !w-[58px] !p-1 [&_.oracle-name]:hidden" /> : <span aria-hidden="true" className="oracle-back block h-[92px] w-[58px] flex-none" />}
        <div className="flex min-w-0 flex-col gap-1">
          {label ? <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{label}</span> : null}
          <p className="m-0 text-[17px] font-semibold">{oracleName(id, t.locale)}</p>
          <p className="m-0 text-xs text-muted">{t("app.guidance.desk_drawn_by", { name: view.firstName })}</p>
          {m ? <p className="m-0 text-[13px] leading-relaxed text-haze">{m.message}</p> : null}
        </div>
      </div>
    );
  };
  if (two) {
    return (
      <section aria-labelledby="desk-g-h" data-testid="desk-guidance" className="panel flex flex-col gap-3 border-t-2 border-t-gold/60 p-4">
        <h2 id="desk-g-h" className="m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{t("app.guidance.both_title")}</h2>
        {card(g.cardId, t("app.guidance.theme"))}
        {card(g.adviceCardId, t("app.guidance.advice"))}
        <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.guidance.desk_role_both", { name: view.firstName })}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="desk-g-h" data-testid="desk-guidance" className="panel flex flex-col gap-3 border-t-2 border-t-gold/60 p-4">
      <h2 id="desk-g-h" className="m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{t(role === "theme" ? "app.guidance.label_theme" : role === "advice" ? "app.guidance.label_advice" : "app.guidance.label_unset")}</h2>
      {card(g.cardId)}
      {onRole ? (
        <>
          <span id="desk-g-role" className="text-sm font-medium text-haze">{t("app.guidance.desk_read_as")}</span>
          <div role="radiogroup" aria-labelledby="desk-g-role" className="glass grid grid-cols-2 gap-0.5 rounded-full p-[3px]">
            {(["theme", "advice"] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={r === role} disabled={busy} onClick={() => void choose(r)} className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${r === role ? "glass-lens" : "bg-transparent"}`}>
                {t(`app.guidance.${r}`)}
              </button>
            ))}
          </div>
          <p className="m-0 text-[13px] leading-relaxed text-haze" aria-live="polite">{note}</p>
          {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.guidance.save_failed")}</p> : null}
        </>
      ) : null}
    </section>
  );
}

function Write({ view, onSent }: { view: DeskRequest; onSent: () => void }) {
  const { t } = useSession();
  const three = view.spread === "three";
  // A Zi Wei reply: free paragraphs with a three-card reply's room (7 paragraphs, 4,000 characters; 6,000 for a whole chart).
  const zw = Boolean(view.ziwei);
  const start: Draft = view.draft ?? { paragraphs: three ? ["", "", ""] : [""], closing: "" };
  const [draft, setDraft] = useState<Draft>(start);
  const [check, setCheck] = useState(view.checkDefault);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ code: string; box?: string } | null>(null);
  const [role, setRole] = useState<GuidanceSeal | null>(view.guidance?.role ?? null);
  const needsRole = Boolean(view.guidance) && !role;
  const saved = useAutosave(`/api/desk/${encodeURIComponent(view.id)}/draft`, draft, !busy);
  const max = view.ziwei?.scope === "chart" ? 6_000 : three || zw ? 4_000 : 2_000;
  const used = draft.paragraphs.reduce((n, p) => n + p.length, 0) + draft.closing.length;
  const complete = draft.paragraphs.every((p) => p.trim()) && draft.closing.trim().length > 0 && used <= max;
  const edit = (i: number, v: string) => (setDraft((d) => ({ ...d, paragraphs: d.paragraphs.map((p, k) => (k === i ? v : p)) })), setProblem(null));
  async function send() {
    setBusy(true);
    setProblem(null);
    const res = await postJson<{ status: string }>(`/api/desk/${encodeURIComponent(view.id)}/send`, { ...draft, check });
    setBusy(false);
    if (res.ok) return onSent();
    const d = res.data as { error?: string; box?: string };
    setProblem({ code: d.error ?? "failed", box: d.box });
  }
  const flaggedBox = (box: string) => problem?.code === "contact_details" && problem.box === box;
  const pairs = three ? [0, 1, 2].map((i) => view.cards.filter((c) => c.position === ["past", "present", "future"][i])) : [];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), void send())}>
        <span className="text-xs text-muted" aria-live="polite">
          {saved === "saving" ? t("app.desk.saving") : saved === "saved" ? t("app.desk.saved") : saved === "failed" ? t("app.common.went_wrong") : ""}
        </span>
        <Notes view={view} t={t} />
        {draft.paragraphs.map((p, i) => {
          const label = three && i < 3 ? (view.oracle ? t(ORACLE_THREE[i]!) : t(POSITIONS[i]!)) : t("app.desk.paragraph", { n: String(i + 1) });
          const pair = pairs[i];
          return (
            <div key={i} className="flex flex-col gap-1.5">
              <label htmlFor={`p${i}`} className="text-[11px] font-semibold uppercase tracking-[0.04em] font-mono text-muted">
                {label}
              </label>
              {pair?.length ? <span className="text-xs leading-relaxed text-haze">{pair.map((c) => c.name).join(" with ")}</span> : null}
              <textarea id={`p${i}`} className={`input min-h-28 resize-y ${flaggedBox(`paragraph_${i + 1}`) ? "border-[#E8A87C]" : ""}`} maxLength={1_200} value={p} onChange={(e) => edit(i, e.target.value)} aria-describedby={flaggedBox(`paragraph_${i + 1}`) ? "contact-note" : undefined} />
            </div>
          );
        })}
        {(view.guidance || zw ? draft.paragraphs.length < 7 : !three && draft.paragraphs.length < 6) ? (
          <button type="button" className="btn-ghost self-start" onClick={() => setDraft((d) => ({ ...d, paragraphs: [...d.paragraphs, ""] }))}>
            {t("app.desk.add_paragraph")}
          </button>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="closing" className="text-[11px] font-semibold uppercase tracking-[0.04em] font-mono text-muted">
            {t("app.desk.closing")}
          </label>
          <input id="closing" className={`input ${flaggedBox("closing") ? "border-[#E8A87C]" : ""}`} maxLength={300} value={draft.closing} onChange={(e) => (setDraft((d) => ({ ...d, closing: e.target.value })), setProblem(null))} />
          <span className={`text-right text-xs ${used > max ? "text-error" : "text-muted"}`}>{t("app.desk.count", { n: used.toLocaleString("en-GB"), max: max.toLocaleString("en-GB") })}</span>
        </div>
        <CheckBox view={view} check={check} setCheck={setCheck} t={t} />
        {problem ? (
          <p id="contact-note" role="alert" className="m-0 text-sm text-error">
            {problem.code === "contact_details" ? t("app.desk.contact_in") : problem.code === "not_held" ? t("app.desk.not_held") : problem.code === "guidance_role" ? t("app.guidance.desk_choose") : t("app.common.went_wrong")}
          </p>
        ) : null}
        {needsRole ? <p className="m-0 text-sm text-haze">{t("app.guidance.desk_choose")}</p> : null}
        <button type="submit" className="btn-primary" disabled={busy || !complete || needsRole} aria-busy={busy || undefined}>
          {t("app.desk.send")}
        </button>
        <Release view={view} />
      </form>
      {/* The cards come first on a phone, so the reader sees them before writing. */}
      <div className="order-first flex flex-col gap-4 lg:sticky lg:top-6 lg:order-none">
        {view.cards.length ? <Cards cards={view.cards} t={t} firstName={view.firstName} /> : null}
        <DeskSpread cards={view.cards} t={t} />
        {view.guidance ? <DeskGuidance view={view} role={role} onRole={(r) => (setRole(r), setProblem(null))} /> : null}
      </div>
    </div>
  );
}

/** Answering the person's one follow-up, with the same checks as the reply. */
function Answer({ view, onSent }: { view: DeskRequest; onSent: () => void }) {
  const { t } = useSession();
  const [text, setText] = useState(view.followUp?.draft ?? "");
  const [check, setCheck] = useState(view.checkDefault);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function send() {
    setBusy(true);
    setProblem(null);
    const res = await postJson(`/api/desk/${encodeURIComponent(view.id)}/follow-up`, { answer: text, check });
    setBusy(false);
    if (res.ok) return onSent();
    setProblem((res.data as { error?: string }).error ?? "failed");
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), void send())}>
        <Notes view={view} t={t} />
        <section className="panel flex flex-col gap-2 border-accent p-4">
          <h2 className="m-0 text-base font-semibold">{t("app.desk.fu_title", { name: view.firstName })}</h2>
          <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed">{view.followUp?.question}</p>
        </section>
        <label htmlFor="answer" className="text-[11px] font-semibold uppercase tracking-[0.04em] font-mono text-muted">
          {t("app.desk.fu_answer")}
        </label>
        <textarea id="answer" className="input min-h-32 resize-y" maxLength={2_000} value={text} onChange={(e) => (setText(e.target.value), setProblem(null))} />
        <CheckBox view={view} check={check} setCheck={setCheck} t={t} />
        {problem ? (
          <p role="alert" className="m-0 text-sm text-error">
            {problem === "contact_details" ? t("app.desk.contact_in") : problem === "not_held" ? t("app.desk.not_held") : t("app.common.went_wrong")}
          </p>
        ) : null}
        <button type="submit" className="btn-primary" disabled={busy || !text.trim()} aria-busy={busy || undefined}>
          {t("app.desk.fu_send")}
        </button>
      </form>
      <div className="order-first flex flex-col gap-4 lg:order-none">
        {view.reply ? (
          <section aria-labelledby="sent-h" className="panel flex flex-col gap-2 p-4">
            <h2 id="sent-h" className="m-0 text-sm font-semibold text-haze">{t("app.desk.fu_your_reading")}</h2>
            {view.reply.paragraphs.map((p, i) => (
              <p key={i} className="m-0 whitespace-pre-line text-[13px] leading-relaxed text-haze">{p}</p>
            ))}
            <p className="m-0 font-display text-lg text-accent">{view.reply.closing}</p>
          </section>
        ) : null}
        {view.cards.length ? <Cards cards={view.cards} t={t} firstName={view.firstName} /> : null}
        <DeskSpread cards={view.cards} t={t} />
        {view.guidance ? <DeskGuidance view={view} role={view.guidance.role} /> : null}
      </div>
    </div>
  );
}

/** Giving a held request back to the queue: asks once more first (it counts as a missed hold). */
function Release({ view }: { view: DeskRequest }) {
  const { t } = useSession();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  async function release() {
    setBusy(true);
    // Whatever the answer (already gone back, or released now), the Desk shows where it stands.
    await postJson(`/api/desk/${encodeURIComponent(view.id)}/release`, {});
    setBusy(false);
    go("/desk", { replace: true });
  }
  if (!sure)
    return (
      <button type="button" className="self-start text-sm text-haze underline" onClick={() => setSure(true)}>
        {t("app.desk.release")}
      </button>
    );
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-accent/30 p-3.5">
      <span className="text-sm text-haze">{t("app.desk.release_note")}</span>
      <div className="actions">
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => void release()}>
          {t("app.desk.release")}
        </button>
      </div>
    </div>
  );
}
