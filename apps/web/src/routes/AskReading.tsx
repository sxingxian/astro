import { FlipCard } from "@/components/draw/FlipCard";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { ShareButton } from "@/components/share/ShareButton";
import { sharePositions } from "@/lib/share/input";
import { cardName } from "@astro/cards";
import type { CardDeck } from "@astro/cards";
import { CardFace } from "@astro/ui";
import { deckFace } from "@/lib/deck";
import type { PaidView } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import type { Locale } from "@astro/copy";
import { formatDate, weekdayOf } from "@astro/copy/dates";
import { postJson } from "@/lib/client";
import { go } from "@/lib/go";
import { kindOf, positionName, positionsOf, seasonName } from "@/lib/season";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { api } from "../api";
import { Failed, Loading, useData } from "../data";
import { useMarseilleArt } from "../marseille";
import { useSession, useTitle } from "../session";
import { clearAskDraft } from "../ask-draft";
import { GuidanceBlock, shareGuidance } from "../guidance/GuidanceBlock";
import { useOracle } from "../oracle";

const POLL_MS = 2_000;
/** A real reader takes hours, not seconds: their progress is asked for less often. */
const READER_POLL_MS = 20_000;
const POLL_FOR_MS = 10 * 60_000;
const LIVE = new Set(["awaiting_payment", "writing", "refunding", "offered", "queued", "claimed", "reader_picking", "checking", "follow_up"]);
const WITH_READER = new Set(["offered", "queued", "claimed", "reader_picking", "checking"]);

/** A paid reading (mockups P3, P4, P5, A5, D2, D3): confirming, being written, ready, refunded or closed. */
export default function AskReadingPage() {
  const { t } = useSession();
  useTitle(t("app.paid.meta"));
  const { id = "" } = useParams();
  const path = `/api/ask/${encodeURIComponent(id)}`;
  const { data, error } = useData<PaidView>(path);
  const [live, setLive] = useState<PaidView | null>(null);
  const view = live ?? data;

  // While payment is confirmed, the reading is written or a refund goes through: ask again every 2 seconds (for up to
  // 10 minutes), quietly (no progress line), and move on to picking as soon as the cards are sealed.
  useEffect(() => {
    if (!view || (!LIVE.has(view.status) && !CHALLENGE_LIVE.has(view.challenge?.status ?? ""))) return;
    const started = Date.now();
    const timer = setInterval(
      () => {
        if (Date.now() - started > POLL_FOR_MS) return clearInterval(timer);
        api<PaidView>(path).then(setLive, () => undefined);
      },
      view.kind === "reader" && view.status !== "awaiting_payment" && view.status !== "refunding" ? READER_POLL_MS : POLL_MS
    );
    return () => clearInterval(timer);
  }, [path, view?.status, view?.kind, view?.challenge?.status]);
  const reload = () => api<PaidView>(path).then(setLive, () => undefined);
  // An Astro Marseille reading's cards are drawn in its line art (its own file), loaded before the page shows.
  const art = useMarseilleArt(view?.reading?.deck === "astro_marseille");
  useEffect(() => {
    if (view?.status === "picking") go(`/ask/${view.id}/pick`, { replace: true });
    // Paid for: the question is done, so the next Ask starts empty. Before payment (or if it expired) it's kept.
    if (view && view.status !== "awaiting_payment" && view.status !== "expired") clearAskDraft();
  }, [view?.status, view?.id]);

  if (error) return <Failed error={error} />;
  if (!view || view.status === "picking" || (view.reading?.deck === "astro_marseille" && !art)) return <Loading />;
  if (view.status === "awaiting_payment") return <Confirming view={view} />;
  if (view.status === "writing") return <Progress view={view} />;
  if (view.kind === "reader" && WITH_READER.has(view.status)) return <ReaderProgress view={view} onChange={reload} />;
  if (view.kind === "reader" && (view.status === "ready" || view.status === "follow_up" || view.status === "answered")) return <ReaderReady view={view} onChange={reload} />;
  if (view.status === "ready") return <Ready view={view} onChange={setLive} />;
  if (view.status === "expired") return <Closed />;
  return <Refunded view={view} />;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="m-0 rounded-2xl border border-accent/15 bg-ink px-4 py-1.5">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-accent/10 py-2.5 text-sm last:border-0">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 min-w-0 truncate text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The spread's name: a seasonal spread's own name when the reading is of one (priced as Three pairs). */
const spreadName = (t: ReturnType<typeof useSession>["t"], s: "one" | "three", reading?: PaidView["reading"]) =>
  reading?.spread === "season" ? seasonName(kindOf(reading.season), t) : t(s === "one" ? "app.ask.spread_one" : "app.ask.spread_three");
/** Position names for sharing: a seasonal spread's, or Past, Present and Future. */
const positionNames = (t: ReturnType<typeof useSession>["t"], reading: NonNullable<PaidView["reading"]>) =>
  reading.spread === "season" ? positionsOf(kindOf(reading.season)).map((p) => positionName(p, t)) : [t("app.draw.past"), t("app.draw.present"), t("app.draw.future")];

function Confirming({ view }: { view: PaidView }) {
  const { t } = useSession();
  return (
    <div data-page className="mx-auto flex max-w-xl flex-col items-center gap-6 py-6 text-center">
      <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={t("app.layout.loading")} className="motion-safe:animate-spin">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgb(140 178 255 / 0.2)" strokeWidth="3" />
        <path d="M32 6a26 26 0 0 1 26 26" fill="none" stroke="#8CB2FF" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div role="status" className="flex flex-col gap-2">
        <h1 className="m-0 font-display text-[32px] font-medium leading-tight">{t("app.paid.confirming_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.paid.confirming_text")}</p>
      </div>
      <div className="w-full text-left">
        <Rows rows={[[t("app.paid.row_question"), view.question || t("app.paid.general")], [t("app.paid.row_spread"), spreadName(t, view.spread, view.reading)], [t("app.paid.row_paid"), formatMoney(view.amount, view.currency)]]} />
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.paid.leave_note")}</p>
    </div>
  );
}

type Step = { key: string; title: string; note: string; state: "done" | "now" | "flag" | "later" };

function Progress({ view }: { view: PaidView }) {
  const { t } = useSession();
  const s = view.step;
  const fp = view.reading?.decks[0]?.fingerprint ?? "";
  const short = fp ? `${fp.slice(0, 4)}…${fp.slice(-4)}` : "";
  const at = ({ write: 0, revise: 0, check_1: 1, check_2: 2 } as Record<string, number>)[s ?? "write"] ?? 0;
  const done = (n: number): Step["state"] => (at > n ? "done" : at === n ? "now" : "later");
  const steps: Step[] = view.revised || s === "revise"
    ? [
        { key: "sealed", title: t("app.paid.step_sealed"), note: t("app.paid.step_sealed_note", { fp: short }), state: "done" },
        { key: "written", title: t("app.paid.step_written"), note: t("app.paid.step_write_note"), state: "done" },
        { key: "revise", title: t("app.paid.step_revise"), note: t("app.paid.step_revise_note"), state: s === "revise" ? "now" : "done" },
        { key: "check1", title: t("app.paid.step_check1"), note: t("app.paid.step_check1_note"), state: s === "revise" ? "later" : s === "check_1" ? "now" : "done" },
        { key: "check2", title: t("app.paid.step_check2"), note: t("app.paid.step_check2_note"), state: s === "check_2" ? "now" : "later" }
      ]
    : [
        { key: "sealed", title: t("app.paid.step_sealed"), note: t("app.paid.step_sealed_note", { fp: short }), state: "done" },
        { key: "write", title: s === "write" ? t("app.paid.step_write") : t("app.paid.step_written"), note: t("app.paid.step_write_note"), state: done(0) },
        { key: "check1", title: t("app.paid.step_check1"), note: t("app.paid.step_check1_note"), state: done(1) },
        { key: "check2", title: t("app.paid.step_check2"), note: t("app.paid.step_check2_note"), state: done(2) },
        { key: "ready", title: t("app.paid.step_ready"), note: t("app.paid.step_ready_note"), state: "later" }
      ];
  const revising = view.revised || s === "revise";
  return (
    <div data-page className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1.5 text-center">
        <h1 className="m-0 font-display text-[32px] font-medium leading-tight">{revising ? t("app.paid.revising_title") : t("app.paid.writing_title")}</h1>
        <p className="m-0 text-sm text-haze">{revising ? t("app.paid.revising_text") : t("app.paid.writing_text")}</p>
      </div>
      <ol aria-label={t("app.paid.writing_title")} className="m-0 flex list-none flex-col gap-4 rounded-[18px] border border-accent/15 bg-ink/85 p-5">
        {steps.map((st) => (
          <li key={st.key} className={`flex items-start gap-3.5 ${st.state === "later" ? "opacity-50" : ""}`} aria-current={st.state === "now" ? "step" : undefined}>
            <span
              aria-hidden="true"
              className={`flex size-8 flex-none items-center justify-center rounded-full ${st.state === "done" ? "bg-ok" : st.state === "now" ? "border-2 border-accent" : "border border-dashed border-muted"}`}
            >
              {st.state === "done" ? (
                <svg width="16" height="16" viewBox="0 0 24 24">
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#06080F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : st.state === "now" ? (
                <svg width="16" height="16" viewBox="0 0 24 24" className="motion-safe:animate-spin">
                  <path d="M12 3a9 9 0 1 1-9 9" fill="none" stroke="#8CB2FF" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              ) : null}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[15px] font-medium">{st.title}</span>
              <span className="text-xs leading-snug text-muted">{st.note}</span>
            </span>
          </li>
        ))}
      </ol>
      <p role="status" className="m-0 text-center text-xs leading-relaxed text-muted">
        {t("app.paid.progress_leave")}
      </p>
    </div>
  );
}

type Card = { label: string; id: string; reversed: boolean; clarifier?: string };

/** The drawn cards as the reading shows them: one card, or three positions with their clarifiers. */
function cardsOf(view: PaidView, t: ReturnType<typeof useSession>["t"]): Card[] {
  const decks = view.reading?.decks ?? [];
  const named = (c: { cardId: string; orientation: string }) => ({ id: c.cardId, reversed: c.orientation === "reversed" });
  if (view.reading?.spread === "season") {
    const names = positionNames(t, view.reading);
    return (decks[0]?.cards ?? []).map((c, i) => ({ label: names[i] ?? "", ...named(c) }));
  }
  if (view.spread === "one") return (decks[0]?.cards ?? []).map((c) => ({ label: "", ...named(c) }));
  const majors = decks.find((d) => d.stage === "majors")?.cards ?? [];
  const minors = decks.find((d) => d.stage === "minors")?.cards ?? [];
  const labels = [t("app.draw.past"), t("app.draw.present"), t("app.draw.future")];
  return majors.map((m, i) => ({ label: labels[i] ?? "", ...named(m), clarifier: minors[i] ? `${cardName(minors[i]!.cardId, t.locale)}${minors[i]!.orientation === "reversed" ? ` · ${t("app.paid.reversed")}` : ""}` : undefined }));
}

/** The drawn cards, drawn as the free readings draw them: the face turns over once, a reversed card lies upside down. */
function CardRow({ cards, deck }: { cards: Card[]; deck?: CardDeck }) {
  const { t } = useSession();
  const art = useMarseilleArt(deck === "astro_marseille") ?? undefined; // already loaded by the page
  return (
    <ul className="m-0 flex list-none flex-wrap justify-between gap-4 p-0 lg:justify-start lg:gap-7">
      {cards.map((c, i) => (
        <li key={i} className="flex flex-col items-center gap-1.5">
          {c.label ? <span className="eyebrow">{c.label}</span> : null}
          <FlipCard width={96} height={156} delay={i * 160}><CardFace locale={t.locale} id={c.id} size="sm" reversed={c.reversed} className="!h-full !w-full" deck={deckFace(t, deck, c.id, art)} /></FlipCard>
          <span className="max-w-28 text-center text-[11px] text-haze">
            {c.reversed ? `${t("app.paid.reversed")}${c.clarifier ? " · " : ""}` : ""}
            {c.clarifier ? `+ ${c.clarifier}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A paid reading's guidance card (spec 2026-12-09 §6.3, §6.4): a Theme card sits before the tarot cards and any
 * other after them. Before a real reader delivers, its role isn't shown, only who decides it.
 */
function PaidGuidance({ view, at }: { view: PaidView; at: "before" | "after" }) {
  const { t } = useSession();
  const g = view.guidance;
  const oracle = useOracle(Boolean(g?.card));
  if (!g || (g.role === "theme" ? "before" : "after") !== at) return null;
  const waiting = view.kind === "reader" && !view.reply;
  const note = g.drawnForYou ? t("app.guidance.paid_drawn_for_you") : waiting ? t("app.guidance.paid_reader_decides") : null;
  return <GuidanceBlock guidance={g} sessionId="" drawHref={`/ask/${encodeURIComponent(view.id)}/pick`} oracle={oracle} t={t} note={note} />;
}

/** The Share button for a delivered paid reading: its question and first paragraph are off until ticked. */
function PaidShare({ view, text }: { view: PaidView; text: string | null }) {
  const { t, user } = useSession();
  if (!view.reading) return null;
  const verified = view.drawSource !== "own_deck" && view.drawSource !== "reader_deck";
  return (
    <ShareButton
      day={view.reading.localDay}
      hasQuestion
      hasLines={Boolean(text)}
      input={{ label: t(view.kind === "reader" ? "app.share.label_reader" : "app.share.label_ai"), date: formatDate(view.createdAt, user?.timeZone, t.locale), positions: sharePositions(view.reading, positionNames(t, view.reading), t.locale), question: view.question || null, lines: text ? [text] : [], verified, host: window.location.host, guidance: shareGuidance(view.guidance, t), copy: { invite: t("app.share.invite"), fair: t("app.share.fair") } }}
    />
  );
}

function Ready({ view, onChange: setView }: { view: PaidView; onChange: (v: PaidView) => void }) {
  const { t, user } = useSession();
  const cards = cardsOf(view, t);
  const day = formatDate(view.createdAt, user?.timeZone, t.locale);
  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow">
          {day} · {t("app.journal.ai_reading")} · {spreadName(t, view.spread, view.reading)}
        </span>
        <h1 className="m-0 font-display text-[30px] font-medium leading-tight lg:text-[44px]">{view.question || t("app.paid.general")}</h1>
      </div>
      <p className="m-0 flex items-center gap-2.5 self-start rounded-xl border border-ok/35 bg-ok/10 px-3 py-2.5 text-sm">
        {t("app.paid.checked_badge")} <a href="#how">{t("app.paid.how_link")}</a>
      </p>
      <PaidGuidance view={view} at="before" />
      <CardRow cards={cards} deck={view.reading?.deck} />
      <PaidGuidance view={view} at="after" />
      <PaidShare view={view} text={view.draft?.paragraphs[0] ?? null} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label={t("app.paid.meta")} className="flex flex-col gap-4">
          {view.draft?.paragraphs.map((p, i) => (
            <p key={i} className="m-0 text-[15px] leading-[1.7] text-[#D9E0EA] lg:text-base">
              {p}
            </p>
          ))}
          {view.draft ? (
            <p className="m-0 font-display text-[21px] leading-snug text-accent lg:text-[23px]">
              <span className="sr-only">{t("app.paid.closing_label")}: </span>
              {view.draft.closing}
            </p>
          ) : null}
          <Report view={view} />
          <Challenge view={view} onChange={setView} />
        </section>
        <aside id="how" aria-labelledby="how-h" className="panel flex flex-col gap-3 p-5">
          <h2 id="how-h" className="m-0 text-base font-semibold">
            {t("app.paid.how_title")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm leading-relaxed text-haze">
            <li>✓ {t("app.paid.how_writer", { company: view.checkedBy?.writer ?? "" })}</li>
            <li>✓ {t("app.paid.how_check1", { company: view.checkedBy?.checker1 ?? "" })}</li>
            <li>✓ {t("app.paid.how_check2", { company: view.checkedBy?.checker2 ?? "" })}</li>
          </ul>
          {view.drawSource === "own_deck" ? (
            <p className="m-0 text-sm text-haze">{t("app.paid.drawn_own_deck_self")}</p>
          ) : view.reading ? (
            <a href={`/reading/${view.reading.sessionId}/verify?from=/ask/${encodeURIComponent(view.id)}`} className="text-sm">
              {t("app.paid.verify")} · {(view.reading.decks[0]?.fingerprint ?? "").slice(0, 4)}…{(view.reading.decks[0]?.fingerprint ?? "").slice(-4)}
            </a>
          ) : null}
        </aside>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.paid.disclaimer")}</p>
    </div>
  );
}

/** "Challenge this reading" (mockups B1, B2): once per ready AI reading, as the portal sets it. */
/** Polled while written or refunded. Not while a checkout is open: the page confirms that with Stripe once, on load. */
const CHALLENGE_LIVE = new Set(["writing", "refunding"]);
function Challenge({ view, onChange }: { view: PaidView; onChange: (v: PaidView) => void }) {
  const { t, user } = useSession();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"paused" | "failed" | null>(null);
  const c = view.challenge;
  if (!c) return null;
  async function ask() {
    setBusy(true);
    setProblem(null);
    const res = await postJson<{ url?: string }>(`/api/ask/${encodeURIComponent(view.id)}/challenge`, {});
    const url = res.ok ? (res.data as { url?: string }).url : undefined;
    if (url) return void (window.location.href = url);
    if (res.status === 503) setProblem("paused");
    else if (!res.ok && res.status !== 409 && res.status !== 429) setProblem("failed");
    await api<PaidView>(`/api/ask/${encodeURIComponent(view.id)}`).then(onChange, () => undefined);
    setBusy(false);
  }
  if (c.status === "ready" && c.draft)
    return (
      <section aria-labelledby="challenge-h" className="mt-2 flex flex-col gap-3 border-t border-accent/15 pt-5">
        <h2 id="challenge-h" className="m-0 font-display text-[23px] font-medium leading-tight">
          {t("app.challenge.ready_title")}
        </h2>
        <span className="eyebrow">{t("app.challenge.ready_label")}</span>
        {c.draft.paragraphs.map((p, i) => (
          <p key={i} className="m-0 text-[15px] leading-[1.7] text-[#D9E0EA] lg:text-base">
            {p}
          </p>
        ))}
        <p className="m-0 font-display text-[21px] leading-snug text-accent lg:text-[23px]">
          <span className="sr-only">{t("app.paid.closing_label")}: </span>
          {c.draft.closing}
        </p>
      </section>
    );
  const writing = c.status === "writing";
  const failed = c.status === "failed" || c.status === "refunding" || c.status === "refunded";
  const retryLater = c.retryAt && Date.parse(c.retryAt) > Date.now();
  const time = c.retryAt ? new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", timeZone: user?.timeZone }).format(new Date(c.retryAt)) : "";
  if (!writing && !failed && !c.offer) return null;
  const button = c.offer === "paid" && c.price !== null ? t("app.challenge.button_paid", { price: formatMoney(c.price, view.currency) }) : failed ? t("app.challenge.retry") : t("app.challenge.button");
  return (
    <section aria-labelledby="challenge-h" className="panel mt-2 flex flex-col gap-3 p-5">
      <h2 id="challenge-h" className="m-0 text-base font-semibold">
        {t("app.challenge.title")}
      </h2>
      {writing ? (
        <p role="status" className="m-0 text-sm text-haze">
          {t("app.challenge.writing")}
        </p>
      ) : failed ? (
        <p role="status" className="m-0 text-sm text-haze">
          {t("app.challenge.failed")} {c.status === "failed" ? (c.retryAt ? (retryLater ? t("app.challenge.retry_at", { time }) : "") : "") : t("app.challenge.refunded")}
        </p>
      ) : (
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.challenge.body")}</p>
      )}
      {c.offer === "paused" || problem === "paused" ? (
        <p role="status" className="m-0 text-sm text-haze">
          {t("app.challenge.paused")}
        </p>
      ) : c.offer && !writing && !retryLater ? (
        <div className="actions">
          <button type="button" className="btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => void ask()}>
            {button}
          </button>
        </div>
      ) : null}
      {problem === "failed" ? (
        <p role="alert" className="m-0 text-sm text-error">
          {t("app.common.went_wrong")}
        </p>
      ) : null}
    </section>
  );
}

/* ---------- Real reader readings (mockups R2, R3) ---------- */

/** "Wed, 02 Dec 2026, 09:42" (or "2026年12月2日 星期三 09:42") in the person's time zone. */
function when(iso: string, zone: string, locale: Locale = "en"): string {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(d);
  if (locale === "zh") return `${formatDate(iso, zone, "zh")} ${weekdayOf(d, zone, "zh")} ${time}`;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: zone }).format(d);
  return `${day}, ${formatDate(iso, zone)}, ${time}`;
}
const timeOf = (iso: string, zone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));

function Steps({ label, steps }: { label: string; steps: Step[] }) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col gap-4 rounded-[18px] border border-accent/15 bg-ink/85 p-5">
      {steps.map((st) => (
        <li key={st.key} className={`flex items-start gap-3.5 ${st.state === "later" ? "opacity-50" : ""}`} aria-current={st.state === "now" ? "step" : undefined}>
          <span aria-hidden="true" className={`flex size-8 flex-none items-center justify-center rounded-full ${st.state === "done" ? "bg-ok" : st.state === "now" ? "border-2 border-accent" : "border border-dashed border-muted"}`}>
            {st.state === "done" ? (
              <svg width="16" height="16" viewBox="0 0 24 24">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#06080F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[15px] font-medium">{st.title}</span>
            {st.note ? <span className="text-xs leading-snug text-muted">{st.note}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Waiting for a reader, with them, or being checked (R2). Cancel while no reader has taken it. */
function ReaderProgress({ view, onChange }: { view: PaidView; onChange: () => void }) {
  const { t, user } = useSession();
  const zone = user?.timeZone ?? "UTC";
  const name = view.readerName ?? t("app.paid.reader_fallback");
  const s = view.status;
  const taken = s === "claimed" || s === "reader_picking" || s === "checking";
  const drawn = view.pickedBy === "person" || s === "claimed" || s === "checking";
  const picked = view.reading?.completedAt;
  const steps: Step[] = [
    view.pickedBy === "person"
      ? { key: "cards", title: t("app.paid.step_picked"), note: picked ? t("app.paid.step_picked_note", { time: timeOf(picked, zone) }) : "", state: "done" }
      : { key: "cards", title: t("app.paid.step_reader_draws"), note: drawn ? "" : t("app.paid.step_reader_draws_note"), state: drawn ? "done" : s === "reader_picking" ? "now" : "later" },
    taken
      ? { key: "reader", title: t("app.paid.step_taken", { name }), note: "", state: "done" }
      : s === "offered"
        ? { key: "reader", title: t("app.paid.step_offered", { name }), note: view.offerUntil ? t("app.paid.step_offered_note", { time: timeOf(view.offerUntil, zone) }) : "", state: "now" }
        : { key: "reader", title: t("app.paid.step_queued"), note: t("app.paid.step_queued_note"), state: "now" },
    s === "checking"
      ? { key: "write", title: t("app.paid.step_being_checked"), note: t("app.paid.step_being_checked_note"), state: "now" }
      : { key: "write", title: t("app.paid.step_being_written"), note: t("app.paid.step_being_written_note"), state: s === "claimed" ? "now" : "later" },
    { key: "ready", title: t("app.paid.step_ready_to_read"), note: "", state: "later" }
  ];
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"taken" | "failed" | null>(null);
  async function cancel() {
    setBusy(true);
    setNote(null);
    const res = await postJson(`/api/ask/${encodeURIComponent(view.id)}/cancel`, {});
    setBusy(false);
    if (!res.ok) setNote(res.status === 409 ? "taken" : "failed");
    onChange();
  }
  return (
    <div data-page className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <span className="eyebrow">{t("app.paid.reader_eyebrow", { spread: spreadName(t, view.spread, view.reading) })}</span>
        <h1 className="m-0 font-display text-[30px] font-medium leading-tight">“{view.question}”</h1>
      </div>
      <Steps label={t("app.paid.reader_eyebrow", { spread: spreadName(t, view.spread, view.reading) })} steps={steps} />
      <PaidGuidance view={view} at="after" />
      {view.deadlineAt ? (
        <p className="m-0 text-sm leading-relaxed text-haze">
          {t("app.paid.expected", { when: when(view.deadlineAt, zone, t.locale) })}
        </p>
      ) : null}
      {view.canCancel ? (
        <div className="flex flex-col gap-2.5 rounded-[14px] border border-dashed border-accent/30 p-4">
          <span className="text-sm leading-relaxed text-haze">{t("app.paid.cancel_text")}</span>
          <button type="button" className="btn-ghost" disabled={busy} aria-busy={busy || undefined} onClick={() => void cancel()}>
            {t("app.paid.cancel_button", { price: formatMoney(view.amount, view.currency) })}
          </button>
        </div>
      ) : null}
      {note ? (
        <p role="alert" className="m-0 text-sm text-error">
          {note === "taken" ? t("app.paid.cancel_taken") : t("app.common.went_wrong")}
        </p>
      ) : null}
      <a href="/journal" className="text-center text-sm">
        {t("app.paid.back_journal")}
      </a>
    </div>
  );
}

/** A real reader's reading (R3): the reply, who drew the cards, and the one follow-up. */
function ReaderReady({ view, onChange }: { view: PaidView; onChange: () => Promise<unknown> | void }) {
  const { t, user } = useSession();
  const cards = cardsOf(view, t);
  const name = view.readerName ?? t("app.paid.reader_fallback");
  const day = formatDate(view.createdAt, user?.timeZone, t.locale);
  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow">
          {t("app.paid.read_by", { name })} · {day} · {spreadName(t, view.spread, view.reading)}
        </span>
        <h1 className="m-0 font-display text-[30px] font-medium leading-tight lg:text-[44px]">{view.question}</h1>
      </div>
      <PaidGuidance view={view} at="before" />
      <CardRow cards={cards} deck={view.reading?.deck} />
      <PaidGuidance view={view} at="after" />
      <PaidShare view={view} text={view.reply?.paragraphs[0] ?? null} />
      {view.pickedBy === "reader" ? (
        <p className="m-0 self-start rounded-xl border border-accent/25 bg-accent/5 px-3 py-2.5 text-sm text-haze">
          {view.drawSource !== "reader_deck" ? t("app.paid.drawn_sealed", { name }) : view.reading?.deck === "medieval_feathers" ? t("app.deck.reader_drew", { reader: name }) : t("app.paid.drawn_own_deck", { name })}
        </p>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label={t("app.paid.read_by", { name })} className="flex flex-col gap-4">
          {view.reply?.paragraphs.map((p, i) => (
            <p key={i} className="m-0 whitespace-pre-line text-[15px] leading-[1.7] text-[#D9E0EA] lg:text-base">
              {p}
            </p>
          ))}
          {view.reply ? (
            <p className="m-0 font-display text-[21px] leading-snug text-accent lg:text-[23px]">
              <span className="sr-only">{t("app.paid.closing_label")}: </span>
              {view.reply.closing}
            </p>
          ) : null}
        </section>
        <aside className="flex flex-col gap-4">
          <FollowUp view={view} name={name} onChange={onChange} />
          <ReviewForm view={view} onChange={async () => await onChange()} timeZone={user?.timeZone} />
          <div className="flex justify-between gap-3 text-sm">
            {view.reading && view.drawSource !== "reader_deck" ? <a href={`/reading/${view.reading.sessionId}/verify?from=/ask/${encodeURIComponent(view.id)}`}>{t("app.paid.verify")}</a> : <span />}
          </div>
          <Report view={view} />
        </aside>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.paid.reader_disclaimer")}</p>
    </div>
  );
}

/** The one follow-up: ask it (within the window), wait for it, or read the answer. */
function FollowUp({ view, name, onChange }: { view: PaidView; name: string; onChange: () => void }) {
  const { t, user } = useSession();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"support" | "contact" | "closed" | "failed" | null>(null);
  const f = view.followUp;
  if (!f) return null;
  const box = "panel flex flex-col gap-2.5 p-4";
  if (f.question)
    return (
      <section aria-labelledby="fu-h" className={box}>
        <h2 id="fu-h" className="m-0 text-base font-semibold">
          {t("app.paid.fu_asked")}
        </h2>
        <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-moon">{f.question}</p>
        {f.answer ? (
          <>
            <h3 className="m-0 mt-2 text-sm font-semibold text-accent">{t("app.paid.fu_answer", { name })}</h3>
            <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed text-[#D9E0EA]">{f.answer}</p>
          </>
        ) : (
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.paid.fu_waiting", { name })}</p>
        )}
      </section>
    );
  const open = view.status === "ready" && f.until !== null && new Date(f.until).getTime() > Date.now();
  if (!open) return <p className="m-0 text-sm text-muted">{t("app.paid.fu_closed")}</p>;
  async function send() {
    const q = text.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    const res = await postJson(`/api/ask/${encodeURIComponent(view.id)}/follow-up`, { question: q });
    setBusy(false);
    if (res.ok) return onChange();
    const code = (res.data as { error?: string }).error;
    setError(code === "support" ? "support" : code === "contact_details" ? "contact" : code === "closed" ? "closed" : "failed");
  }
  return (
    <form aria-labelledby="fu-h" className="flex flex-col gap-2.5 rounded-2xl border border-accent bg-ink p-4" onSubmit={(e) => (e.preventDefault(), void send())}>
      <h2 id="fu-h" className="m-0 text-base font-semibold">
        {t("app.paid.fu_title", { name })}
      </h2>
      <span className="text-[13px] leading-relaxed text-haze">{t("app.paid.fu_text", { date: formatDate(f.until!, user?.timeZone, t.locale) })}</span>
      <label htmlFor="fu-q" className="sr-only">
        {t("app.paid.fu_label")}
      </label>
      <textarea id="fu-q" className="input min-h-24 resize-none" rows={3} maxLength={500} placeholder={t("app.paid.fu_placeholder")} value={text} onChange={(e) => (setText(e.target.value), setError(null))} />
      {error ? (
        <p role="alert" className="m-0 text-sm text-error">
          {error === "support" ? t("app.paid.fu_support") : error === "contact" ? t("app.paid.fu_contact") : error === "closed" ? t("app.paid.fu_closed") : t("app.common.went_wrong")}
        </p>
      ) : null}
      <button type="submit" className="btn-primary" disabled={busy || !text.trim()} aria-busy={busy || undefined}>
        {t("app.paid.fu_send")}
      </button>
    </form>
  );
}

const KINDS = ["not_my_question", "wrong_cards", "upsetting", "other"] as const;

function Report({ view }: { view: PaidView }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("not_my_question");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(view.problemReported);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (sent) return <p className="m-0 text-sm text-haze">{view.problemReported ? t("app.paid.report_done") : t("app.paid.report_sent")}</p>;
  if (!open)
    return (
      <div className="actions">
        <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
          {t("app.paid.report_button")}
        </button>
      </div>
    );
  async function send() {
    setBusy(true);
    setFailed(false);
    const res = await postJson(`/api/ask/${encodeURIComponent(view.id)}/problem`, { kind, ...(note.trim() ? { note: note.trim() } : {}) });
    setBusy(false);
    if (res.ok || res.status === 409) return setSent(true);
    setFailed(true);
  }
  return (
    <form className="panel flex flex-col gap-3 p-5" onSubmit={(e) => (e.preventDefault(), void send())}>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 font-semibold">{t("app.paid.report_title")}</legend>
        {KINDS.map((k) => (
          <label key={k} className="flex items-center gap-2.5 text-sm">
            <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
            {t(`app.paid.report_${k}`)}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1.5 text-sm text-haze">
        {t("app.paid.report_note")}
        <textarea className="input min-h-20 resize-none" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.common.went_wrong")}</p> : null}
      <div className="actions">
        <button type="submit" className="btn-primary" disabled={busy} aria-busy={busy || undefined}>
          {t("app.paid.report_send")}
        </button>
      </div>
    </form>
  );
}

function Refunded({ view }: { view: PaidView }) {
  const { t } = useSession();
  const reason = view.refundReason ?? "manual";
  const done = view.status === "refunded";
  // A held card that was let go: nothing was taken, so it's not a refund.
  const released = done && !view.charged;
  const amount = formatMoney(view.amount, view.currency);
  return (
    <div data-page className="flex flex-col gap-6">
      <h1 className="m-0 font-display text-[34px] font-medium leading-tight lg:text-5xl">{released ? t("app.paid.released_title") : done ? t("app.paid.refunded_title") : t("app.paid.refunding_title")}</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <section className="panel flex flex-col gap-4 p-5 lg:p-6">
          <p className="m-0 text-[15px] leading-relaxed text-[#D9E0EA]">{released ? t(reason === "no_reader" ? "app.paid.released_no_reader" : reason === "cancelled" ? "app.paid.released_cancelled" : reason === "oracle_off" ? "app.paid.released_oracle_off" : "app.paid.released_text") : t(`app.paid.reason_${reason}` as "app.paid.reason_manual")}</p>
          <blockquote className="m-0 rounded-[14px] bg-night px-4 py-3.5 font-display text-xl leading-snug">{view.question ? `“${view.question}”` : t("app.paid.general")}</blockquote>
          <div className="actions">
            <a className="btn-primary" href="/ask">
              {t("app.paid.ask_again")}
            </a>
            <a className="btn-ghost" href="/journal">
              {t("app.paid.back_journal")}
            </a>
          </div>
        </section>
        <section className="flex flex-col gap-3">
          <Rows rows={released ? [[t("app.paid.row_released"), t("app.paid.row_released_value", { amount })], [t("app.paid.row_when"), t("app.paid.row_released_when")]] : [[t("app.paid.row_refunded"), t("app.paid.row_refunded_value", { amount })], [t("app.paid.row_when"), t("app.paid.row_when_value")]]} />
          <p className="m-0 text-xs text-muted">{t("app.paid.emailed")}</p>
        </section>
      </div>
    </div>
  );
}

function Closed() {
  const { t } = useSession();
  return (
    <div data-page className="flex max-w-xl flex-col gap-4">
      <h1 className="m-0 font-display text-4xl font-medium">{t("app.paid.expired_title")}</h1>
      <p className="m-0 leading-relaxed text-haze">{t("app.paid.expired_text")}</p>
      <div className="actions">
        <a className="btn-primary" href="/ask">
          {t("app.paid.ask_again")}
        </a>
      </div>
    </div>
  );
}
