import type { EarningLine, PayoutLine } from "@astro/app-core/paid/reader/earnings";
import { formatMoney } from "@astro/app-core/paid/money";
import { formatDate } from "@astro/copy/dates";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { spreadOf } from "./Desk";

/** "Nov 2026" from "2026-11-01": the month part of formatDate's "01 Nov 2026". */
const monthName = (m: string) => formatDate(`${m}T00:00:00Z`).slice(3);

/** The reader's own earnings and payouts, month by month (last 12 months). */
export default function DeskEarningsPage() {
  const { t } = useSession();
  useTitle(t("app.desk.earnings_meta"));
  const { data, error } = useData<{ lines: EarningLine[]; payouts: PayoutLine[] }>("/api/desk/earnings");
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const months = [...new Set(data.lines.map((l) => l.month))];
  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <a href="/desk" className="hidden text-sm lg:inline">← {t("app.desk.back")}</a>
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.desk.earnings_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.earnings_note")}</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          {months.length ? null : <p className="m-0 text-haze">{t("app.desk.earnings_empty")}</p>}
          {months.map((m) => {
            const lines = data.lines.filter((l) => l.month === m);
            const totals = [...new Set(lines.map((l) => l.currency))].map((c) => formatMoney(lines.filter((l) => l.currency === c).reduce((n, l) => n + l.amount, 0), c));
            return (
              <section key={m} aria-labelledby={`m-${m}`} className="panel flex flex-col p-4">
                <h2 id={`m-${m}`} className="m-0 mb-1 flex justify-between text-base font-semibold">
                  <span>{monthName(m)}</span>
                  <span>{totals.join(" + ")}</span>
                </h2>
                <ul className="m-0 flex list-none flex-col p-0">
                  {lines.map((l, i) => (
                    <li key={i} className="flex min-h-11 items-center justify-between gap-3 border-b border-gold/10 py-2 text-sm last:border-0">
                      <span className="flex flex-col">
                        <span>{l.kind === "earned" ? t("app.desk.earned") : t("app.desk.reversed_line")}{l.spread ? ` · ${spreadOf(t, l.spread)}` : ""}</span>
                        <span className="text-xs text-muted">{l.paid ? t("app.desk.paid_out") : t("app.desk.unpaid")}</span>
                      </span>
                      <span className={l.amount < 0 ? "text-[#E8A87C]" : ""}>{formatMoney(l.amount, l.currency)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <section aria-labelledby="po-h" className="panel flex flex-col gap-2 p-4">
          <h2 id="po-h" className="m-0 text-base font-semibold">{t("app.desk.payouts_title")}</h2>
          {data.payouts.length ? (
            <ul className="m-0 flex list-none flex-col p-0">
              {data.payouts.map((p, i) => (
                <li key={i} className="flex flex-col gap-0.5 border-b border-gold/10 py-2 text-sm last:border-0">
                  <span>{t("app.desk.payout_line", { month: monthName(p.month), amount: formatMoney(p.total, p.currency) })}</span>
                  {p.note ? <span className="text-xs text-muted">{p.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-sm text-muted">{t("app.desk.earnings_empty")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
