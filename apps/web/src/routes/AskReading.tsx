import { getCard } from "@astro/cards";
import type { PaidView } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { formatDate } from "@astro/copy/dates";
import { postJson } from "@/lib/client";
import { go } from "@/lib/go";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { api } from "../api";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";

const POLL_MS = 2_000;
const POLL_FOR_MS = 10 * 60_000;
const LIVE = new Set(["awaiting_payment", "writing", "refunding"]);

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
    if (!view || !LIVE.has(view.status)) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > POLL_FOR_MS) return clearInterval(timer);
      api<PaidView>(path).then(setLive, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [path, view?.status]);
  useEffect(() => {
    if (view?.status === "picking") go(`/ask/${view.id}/pick`, { replace: true });
  }, [view?.status, view?.id]);

  if (error) return <Failed error={error} />;
  if (!view || view.status === "picking") return <Loading />;
  if (view.status === "awaiting_payment") return <Confirming view={view} />;
  if (view.status === "writing") return <Progress view={view} />;
  if (view.status === "ready") return <Ready view={view} />;
  if (view.status === "expired") return <Closed />;
  return <Refunded view={view} />;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="m-0 rounded-2xl border border-gold/15 bg-ink px-4 py-1.5">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-gold/10 py-2.5 text-sm last:border-0">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 min-w-0 truncate text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const spreadName = (t: ReturnType<typeof useSession>["t"], s: "one" | "three") => t(s === "one" ? "app.ask.spread_one" : "app.ask.spread_three");

function Confirming({ view }: { view: PaidView }) {
  const { t } = useSession();
  return (
    <div data-page className="mx-auto flex max-w-xl flex-col items-center gap-6 py-6 text-center">
      <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={t("app.layout.loading")} className="motion-safe:animate-spin">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgb(216 180 106 / 0.2)" strokeWidth="3" />
        <path d="M32 6a26 26 0 0 1 26 26" fill="none" stroke="#D8B46A" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div role="status" className="flex flex-col gap-2">
        <h1 className="m-0 font-display text-[32px] font-medium leading-tight">{t("app.paid.confirming_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.paid.confirming_text")}</p>
      </div>
      <div className="w-full text-left">
        <Rows rows={[[t("app.paid.row_question"), view.question], [t("app.paid.row_spread"), spreadName(t, view.spread)], [t("app.paid.row_paid"), formatMoney(view.amount, view.currency)]]} />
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
      <ol aria-label={t("app.paid.writing_title")} className="m-0 flex list-none flex-col gap-4 rounded-[18px] border border-gold/15 bg-ink/85 p-5">
        {steps.map((st) => (
          <li key={st.key} className={`flex items-start gap-3.5 ${st.state === "later" ? "opacity-50" : ""}`} aria-current={st.state === "now" ? "step" : undefined}>
            <span
              aria-hidden="true"
              className={`flex size-8 flex-none items-center justify-center rounded-full ${st.state === "done" ? "bg-ok" : st.state === "now" ? "border-2 border-gold" : "border border-dashed border-muted"}`}
            >
              {st.state === "done" ? (
                <svg width="16" height="16" viewBox="0 0 24 24">
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#0B0B14" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : st.state === "now" ? (
                <svg width="16" height="16" viewBox="0 0 24 24" className="motion-safe:animate-spin">
                  <path d="M12 3a9 9 0 1 1-9 9" fill="none" stroke="#D8B46A" strokeWidth="2.2" strokeLinecap="round" />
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

type Card = { label: string; name: string; reversed: boolean; clarifier?: string };

/** The drawn cards as the reading shows them: one card, or three positions with their clarifiers. */
function cardsOf(view: PaidView, t: ReturnType<typeof useSession>["t"]): Card[] {
  const decks = view.reading?.decks ?? [];
  const named = (c: { cardId: string; orientation: string }) => ({ name: getCard(c.cardId).name, reversed: c.orientation === "reversed" });
  if (view.spread === "one") return (decks[0]?.cards ?? []).map((c) => ({ label: "", ...named(c) }));
  const majors = decks.find((d) => d.stage === "majors")?.cards ?? [];
  const minors = decks.find((d) => d.stage === "minors")?.cards ?? [];
  const labels = [t("app.draw.past"), t("app.draw.present"), t("app.draw.future")];
  return majors.map((m, i) => ({ label: labels[i] ?? "", ...named(m), clarifier: minors[i] ? `${named(minors[i]!).name}${minors[i]!.orientation === "reversed" ? ` · ${t("app.paid.reversed")}` : ""}` : undefined }));
}

function Ready({ view }: { view: PaidView }) {
  const { t, user } = useSession();
  const cards = cardsOf(view, t);
  const day = formatDate(view.createdAt, user?.timeZone);
  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow">
          {day} · {t("app.journal.ai_reading")} · {spreadName(t, view.spread)}
        </span>
        <h1 className="m-0 font-display text-[30px] font-medium leading-tight lg:text-[44px]">{view.question}</h1>
      </div>
      <p className="m-0 flex items-center gap-2.5 self-start rounded-xl border border-ok/35 bg-ok/10 px-3 py-2.5 text-sm">
        {t("app.paid.checked_badge")} <a href="#how">{t("app.paid.how_link")}</a>
      </p>
      <ul className="m-0 flex list-none flex-wrap justify-between gap-4 p-0 lg:justify-start lg:gap-7">
        {cards.map((c, i) => (
          <li key={i} className="flex flex-col items-center gap-1.5">
            {c.label ? <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">{c.label}</span> : null}
            <span className={`flex h-[156px] w-24 items-end justify-center rounded-[10px] border border-gold bg-[linear-gradient(180deg,#EDE6D6,#D9CFB8)] p-2 text-center text-night lg:h-[168px] lg:w-[104px] ${c.reversed ? "rotate-180" : ""}`}>
              <span className={`font-display text-[17px] leading-none ${c.reversed ? "rotate-180" : ""}`}>{c.name}</span>
            </span>
            <span className="max-w-28 text-center text-[11px] text-haze">
              {c.reversed ? `${t("app.paid.reversed")}${c.clarifier ? " · " : ""}` : ""}
              {c.clarifier ? `+ ${c.clarifier}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label={t("app.paid.meta")} className="flex flex-col gap-4">
          {view.draft?.paragraphs.map((p, i) => (
            <p key={i} className="m-0 text-[15px] leading-[1.7] text-[#E3DCCB] lg:text-base">
              {p}
            </p>
          ))}
          {view.draft ? (
            <p className="m-0 font-display text-[21px] leading-snug text-gold lg:text-[23px]">
              <span className="sr-only">{t("app.paid.closing_label")}: </span>
              {view.draft.closing}
            </p>
          ) : null}
          <Report view={view} />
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
          {view.reading ? (
            <a href={`/reading/${view.reading.sessionId}/verify`} className="text-sm">
              {t("app.paid.verify")} · {(view.reading.decks[0]?.fingerprint ?? "").slice(0, 4)}…{(view.reading.decks[0]?.fingerprint ?? "").slice(-4)}
            </a>
          ) : null}
        </aside>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.paid.disclaimer")}</p>
    </div>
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
        <button type="submit" className="btn-gold" disabled={busy} aria-busy={busy || undefined}>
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
  return (
    <div data-page className="flex flex-col gap-6">
      <h1 className="m-0 font-display text-[34px] font-medium leading-tight lg:text-5xl">{done ? t("app.paid.refunded_title") : t("app.paid.refunding_title")}</h1>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel flex flex-col gap-4 p-5 lg:p-6">
          <p className="m-0 text-[15px] leading-relaxed text-[#E3DCCB]">{t(`app.paid.reason_${reason}` as "app.paid.reason_manual")}</p>
          <blockquote className="m-0 rounded-[14px] bg-night px-4 py-3.5 font-display text-xl leading-snug">“{view.question}”</blockquote>
          <div className="actions">
            <a className="btn-gold" href="/ask">
              {t("app.paid.ask_again")}
            </a>
            <a className="btn-ghost" href="/journal">
              {t("app.paid.back_journal")}
            </a>
          </div>
        </section>
        <section className="flex flex-col gap-3">
          <Rows rows={[[t("app.paid.row_refunded"), t("app.paid.row_refunded_value", { amount: formatMoney(view.amount, view.currency) })], [t("app.paid.row_when"), t("app.paid.row_when_value")]]} />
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
        <a className="btn-gold" href="/ask">
          {t("app.paid.ask_again")}
        </a>
      </div>
    </div>
  );
}
