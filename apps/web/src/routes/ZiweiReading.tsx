import { formatDate } from "@astro/copy/dates";
import { palaceText, ziweiLibrary } from "@astro/meanings/ziwei";
import type { Palace } from "@astro/ziwei";
import type { Draft } from "@astro/app-core/paid/replies";
import type { ReviewView } from "@astro/app-core/reviews";
import { formatMoney } from "@astro/app-core/paid/money";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { postJson } from "@/lib/client";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { busy } from "../busy";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";
import { FollowUp } from "../paid/FollowUp";
import { Steps, timeOf, when, type Step } from "../paid/Steps";

// A Zi Wei reading, by AI (Part C2) or a real reader (Part D2): its progress, then the reading itself. Words come from
// the tarot readings' screens where they're the same (checked badge, refunds, follow-up), and the Chart's own where they differ.
interface View {
  id: string;
  status: string;
  scope: "decade" | "year" | "question" | "chart" | "pair";
  question: string;
  currency: "sgd" | "usd";
  amount: number;
  localDay: string;
  draft: Draft | null;
  checkedBy: { writer: string; checker1: string; checker2: string } | null;
  refundReason: string | null;
  charged: boolean;
  palace: Palace | null;
  kind: "ai" | "reader";
  readerName: string | null;
  offerUntil: string | null;
  deadlineAt: string | null;
  canCancel: boolean;
  reply: Draft | null;
  followUp: { question: string | null; answer: string | null; until: string | null } | null;
  review: ReviewView | null;
}
const WITH_READER = new Set(["offered", "queued", "claimed", "checking"]);
const DELIVERED = new Set(["ready", "follow_up", "answered"]);

export default function ZiweiReading() {
  const { t } = useSession();
  useTitle(t("app.chart.reading_meta"));
  const { id = "" } = useParams();
  const { data: r, error } = useData<View>(`/api/ziwei/reading/${encodeURIComponent(id)}`);
  // While it's being paid for or written, look again every few seconds; while a reader has it, now and then.
  const every = !r ? null : r.status === "awaiting_payment" || r.status === "writing" ? 5_000 : WITH_READER.has(r.status) || r.status === "follow_up" ? 20_000 : null;
  useEffect(() => {
    if (!every) return;
    const timer = window.setInterval(() => busy.get() || refreshData(), every);
    return () => window.clearInterval(timer);
  }, [every]);
  if (error) return <Failed error={error} />;
  if (!r) return <Loading />;
  const lib = ziweiLibrary(t.locale === "zh" ? "zh" : "en");
  const scopeName = `${t(`app.chart.ask_name_${r.scope}`)}${r.palace ? ` · ${palaceText(lib, r.palace).name}` : ""}`;

  const head = (
    <div className="flex flex-col gap-1.5">
      <p className="eyebrow text-accent">{r.kind === "reader" ? t("app.ziwei_reader.eyebrow", { scope: scopeName }) : scopeName} · {formatDate(r.localDay, "UTC", t.locale)}</p>
      {r.question ? <p className="m-0 text-[15px] leading-relaxed text-haze">“{r.question}”</p> : null}
    </div>
  );

  if (r.status === "awaiting_payment")
    return (
      <div data-page className="flex page-narrow flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-light">{t("app.paid.confirming_title")}</h1>
      </div>
    );
  if (r.status === "expired")
    return (
      <div data-page className="flex page-narrow flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-light">{t("app.paid.expired_title")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.paid.expired_text")}</p>
        <a href="/chart/ask" className="btn-ghost self-start">{t("app.chart.get_reading")}</a>
      </div>
    );
  if (r.kind === "reader" && WITH_READER.has(r.status)) return <ReaderWaiting view={r} head={head} />;
  if (r.kind === "reader" && DELIVERED.has(r.status)) return <ReaderReply view={r} head={head} />;
  if (r.status === "writing")
    return (
      <div data-page className="flex page-narrow flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-light">{t("app.chart.reading_writing")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.paid.writing_text")}</p>
        <p className="m-0 text-sm text-haze">{t("app.chart.reading_leave")}</p>
      </div>
    );
  if (r.status === "refunding" || r.status === "refunded") {
    const reason = r.refundReason === "checks_failed" || r.refundReason === "no_service" || r.refundReason === "unsafe_question" ? t(`app.paid.reason_${r.refundReason}`) : null;
    return (
      <div data-page className="flex page-narrow flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-light">{t(r.charged ? (r.status === "refunded" ? "app.paid.refunded_title" : "app.paid.refunding_title") : "app.paid.released_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{r.charged ? reason : t("app.paid.released_text")}</p>
        <a href="/chart" className="btn-ghost self-start">{t("app.tabs.chart")}</a>
      </div>
    );
  }

  return (
    <div data-page className="flex page-narrow flex-col gap-5">
      {head}
      <article className="flex flex-col gap-4 rounded-[18px] border border-gold/45 bg-[#0B1020] p-5">
        {r.draft?.paragraphs.map((p, i) => (
          <p key={i} className="m-0 text-[15.5px] leading-relaxed">{p}</p>
        ))}
        {r.draft ? (
          <div className="flex flex-col gap-1 border-t border-nebula pt-4">
            <span className="eyebrow text-accent">{t("app.paid.closing_label")}</span>
            <p className="m-0 text-[15.5px] italic leading-relaxed">{r.draft.closing}</p>
          </div>
        ) : null}
      </article>
      {r.checkedBy ? <p className="m-0 text-[13px] text-haze">{t("app.chart.reading_how", { writer: r.checkedBy.writer, checker1: r.checkedBy.checker1, checker2: r.checkedBy.checker2 })}</p> : null}
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.chart.reading_disclaimer")}</p>
      <a href="/chart" className="btn-ghost self-start">{t("app.tabs.chart")}</a>
    </div>
  );
}

/** A real reader has it (or will soon): who, how far along, when it's due, and cancelling while nobody has taken it. */
function ReaderWaiting({ view, head }: { view: View; head: React.ReactNode }) {
  const { t, user } = useSession();
  const zone = user?.timeZone ?? "UTC";
  const name = view.readerName ?? t("app.paid.reader_fallback");
  const s = view.status;
  const taken = s === "claimed" || s === "checking";
  const steps: Step[] = [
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
    refreshData();
  }
  return (
    <div data-page className="flex page-narrow flex-col gap-5">
      {head}
      <Steps label={t("app.chart.reading_meta")} steps={steps} />
      {view.deadlineAt ? <p className="m-0 text-sm leading-relaxed text-haze">{t("app.paid.expected", { when: when(view.deadlineAt, zone, t.locale) })}</p> : null}
      {view.canCancel ? (
        <div className="flex flex-col gap-2.5 rounded-[14px] border border-dashed border-accent/30 p-4">
          <span className="text-sm leading-relaxed text-haze">{t("app.paid.cancel_text")}</span>
          <button type="button" className="btn-ghost" disabled={busy} aria-busy={busy || undefined} onClick={() => void cancel()}>
            {t("app.paid.cancel_button", { price: formatMoney(view.amount, view.currency) })}
          </button>
        </div>
      ) : null}
      {note ? <p role="alert" className="m-0 text-sm text-error">{note === "taken" ? t("app.paid.cancel_taken") : t("app.common.went_wrong")}</p> : null}
      <a href="/chart" className="btn-ghost self-start">{t("app.tabs.chart")}</a>
    </div>
  );
}

/** A real reader's Zi Wei reading: the reply, the one follow-up and the review, as for tarot. */
function ReaderReply({ view, head }: { view: View; head: React.ReactNode }) {
  const { t, user } = useSession();
  const name = view.readerName ?? t("app.paid.reader_fallback");
  return (
    <div data-page className="flex flex-col gap-6">
      {head}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <article aria-label={t("app.paid.read_by", { name })} className="flex flex-col gap-4 rounded-[18px] border border-gold/45 bg-[#0B1020] p-5">
          <span className="eyebrow">{t("app.paid.read_by", { name })}</span>
          {view.reply?.paragraphs.map((p, i) => (
            <p key={i} className="m-0 whitespace-pre-line text-[15.5px] leading-relaxed">{p}</p>
          ))}
          {view.reply ? (
            <div className="flex flex-col gap-1 border-t border-nebula pt-4">
              <span className="eyebrow text-accent">{t("app.paid.closing_label")}</span>
              <p className="m-0 text-[15.5px] italic leading-relaxed">{view.reply.closing}</p>
            </div>
          ) : null}
        </article>
        <aside className="flex flex-col gap-4">
          <FollowUp view={view} name={name} onChange={refreshData} />
          <ReviewForm view={view} onChange={async () => refreshData()} timeZone={user?.timeZone} />
        </aside>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.ziwei_reader.disclaimer")}</p>
      <a href="/chart" className="btn-ghost self-start">{t("app.tabs.chart")}</a>
    </div>
  );
}
