import { formatDate } from "@astro/copy/dates";
import { palaceText, ziweiLibrary } from "@astro/meanings/ziwei";
import type { Palace } from "@astro/ziwei";
import type { Draft } from "@astro/app-core/paid/replies";
import { useEffect } from "react";
import { useParams } from "react-router";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";

// A Zi Wei AI reading (Part C2): its progress, then the reading itself. Words come from the tarot readings' screens
// where they're the same (checked badge, refunds), and the Chart's own where they differ.
interface View {
  id: string;
  status: string;
  scope: "decade" | "year" | "question";
  question: string;
  localDay: string;
  draft: Draft | null;
  checkedBy: { writer: string; checker1: string; checker2: string } | null;
  refundReason: string | null;
  charged: boolean;
  palace: Palace | null;
}

export default function ZiweiReading() {
  const { t } = useSession();
  useTitle(t("app.chart.reading_meta"));
  const { id = "" } = useParams();
  const { data: r, error } = useData<View>(`/api/ziwei/reading/${encodeURIComponent(id)}`);
  const waiting = r && (r.status === "awaiting_payment" || r.status === "writing");
  // While it's being paid for or written, look again every few seconds.
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(refreshData, 5000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  if (error) return <Failed error={error} />;
  if (!r) return <Loading />;
  const lib = ziweiLibrary(t.locale === "zh" ? "zh" : "en");
  const scopeName = `${t(`app.chart.ask_name_${r.scope}`)}${r.palace ? ` · ${palaceText(lib, r.palace).name}` : ""}`;

  const head = (
    <div className="flex flex-col gap-1.5">
      <p className="eyebrow text-accent">{scopeName} · {formatDate(r.localDay, "UTC", t.locale)}</p>
      {r.question ? <p className="m-0 text-[15px] leading-relaxed text-haze">“{r.question}”</p> : null}
    </div>
  );

  if (r.status === "awaiting_payment")
    return (
      <div data-page className="flex max-w-[560px] flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-medium">{t("app.paid.confirming_title")}</h1>
      </div>
    );
  if (r.status === "expired")
    return (
      <div data-page className="flex max-w-[560px] flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-medium">{t("app.paid.expired_title")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.paid.expired_text")}</p>
        <a href="/chart/ask" className="btn-ghost self-start">{t("app.chart.get_reading")}</a>
      </div>
    );
  if (r.status === "writing")
    return (
      <div data-page className="flex max-w-[560px] flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-medium">{t("app.chart.reading_writing")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.paid.writing_text")}</p>
        <p className="m-0 text-sm text-haze">{t("app.chart.reading_leave")}</p>
      </div>
    );
  if (r.status === "refunding" || r.status === "refunded") {
    const reason = r.refundReason === "checks_failed" || r.refundReason === "no_service" || r.refundReason === "unsafe_question" ? t(`app.paid.reason_${r.refundReason}`) : null;
    return (
      <div data-page className="flex max-w-[560px] flex-col gap-4">
        {head}
        <h1 className="m-0 font-display text-3xl font-medium">{t(r.charged ? (r.status === "refunded" ? "app.paid.refunded_title" : "app.paid.refunding_title") : "app.paid.released_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{r.charged ? reason : t("app.paid.released_text")}</p>
        <a href="/chart" className="btn-ghost self-start">{t("app.tabs.chart")}</a>
      </div>
    );
  }

  return (
    <div data-page className="flex max-w-[560px] flex-col gap-5">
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
