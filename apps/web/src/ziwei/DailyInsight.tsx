import { formatDate, weekdayOf } from "@astro/copy/dates";
import { formatMoney } from "@astro/app-core/paid/money";
import { auxStarText, dailyReading, mainStarText, palaceText, ziweiLibrary, type ReadingLine } from "@astro/meanings/ziwei";
import { BRANCHES, MAIN_STARS, type Palace, type ZiweiChart } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { useMemo, useState } from "react";
import { postJson } from "@/lib/client";
import { useData } from "../data";
import { useSession } from "../session";
import { MutagenChip } from "./ChartGrid";
import { dayStrip } from "./compute";

type Length = "d14" | "d30";
/** The Daily pass as the server sees it (the same pass Numbers sells: `PassView` in app-core). */
interface PassInfo {
  active: { endsOn: string; daysLeft: number } | null;
  currency: "sgd" | "usd";
  prices: { 14: number | null; 30: number | null };
  state: "open" | "paused";
}

/**
 * Inside Telegram (routes/TgZiwei.tsx): the pass comes from the bot's side at launch, its price is in Stars, buying opens
 * Telegram's payment sheet, and there's no Journal to save to.
 */
export interface TgDaily {
  active: PassInfo["active"];
  prices: { 14: number | null; 30: number | null };
  lines: Record<Palace, string> | null;
  priceText: (n: number) => string;
  /** Buys the pass; an error to show, or null. */
  buy: (days: 14 | 30) => Promise<string | null>;
  waiting: boolean;
}

/**
 * Z5: today's palace and the next five days for everyone with a chart; with a Daily pass, Lean on / Help / Go easy. The
 * day's Lean on lines come from the server, only with a pass; the rest is worked out here.
 */
export function DailyInsight({ chart, today, now, tg }: { chart: ZiweiChart; today: string; now: Timing; tg?: TgDaily }) {
  const { t } = useSession();
  const locale = t.locale === "zh" ? "zh" : "en";
  const lib = ziweiLibrary(locale);
  const back = tg ? tg.waiting : new URLSearchParams(window.location.search).get("pass") === "back";
  const { data: appPass } = useData<PassInfo>(tg ? null : back ? "/api/ziwei/pass?back=1" : "/api/ziwei/pass");
  const pass: PassInfo | null | undefined = tg
    ? { active: tg.active, currency: "sgd", prices: tg.prices, state: tg.prices[14] !== null || tg.prices[30] !== null ? "open" : "paused" }
    : appPass;
  const { data: appDay } = useData<{ lines: Record<Palace, string>; endsOn: string }>(!tg && pass?.active ? "/api/ziwei/day" : null);
  const day = tg ? (tg.lines ? { lines: tg.lines } : undefined) : appDay;
  const strip = useMemo(() => {
    try {
      return dayStrip(chart, today, 5);
    } catch {
      return [];
    }
  }, [chart, today]);
  const [length, setLength] = useState<Length>("d30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const offer = pass && pass.state === "open" ? { currency: pass.currency, prices: { d14: pass.prices[14], d30: pass.prices[30] } } : null;
  if (!pass || (!pass.active && !offer && !back)) return null;
  const palaceOf = (b: (typeof BRANCHES)[number]) => palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name;
  const starName = (s: ReadingLine["star"]) => ((MAIN_STARS as readonly string[]).includes(s) ? mainStarText(lib, s as never) : auxStarText(lib, s as never)).pinyin;
  // The 30-day pass is chosen first; if only one length has a price, that one.
  const chosen: Length = offer?.prices[length] != null ? length : length === "d30" ? "d14" : "d30";
  const price = offer?.prices[chosen] ?? null;

  const buy = async () => {
    setBusy(true);
    setError(null);
    if (tg) {
      const failed = await tg.buy(chosen === "d14" ? 14 : 30);
      setBusy(false);
      return void setError(failed);
    }
    const res = await postJson<{ url?: string }>("/api/ziwei/pass/checkout", { days: chosen === "d14" ? 14 : 30 });
    if (res.ok && res.data.url) return window.location.assign(res.data.url);
    setBusy(false);
    setError(t(res.data.error === "email_not_verified" ? "app.chart.pass_verify" : "app.chart.pass_paused"));
  };

  const part = (title: string, body: string, line?: ReadingLine | null, m?: "lu" | "ji") => (
    <div className="flex flex-col gap-1">
      <h3 className="eyebrow text-accent">{title}</h3>
      {line ? <p className="m-0 text-[13px] text-haze">{m ? <MutagenChip m={m} className="mr-1.5" /> : null}{t("app.chart.lands_on", { star: starName(line.star), palace: palaceText(lib, line.palace).name })}</p> : null}
      <p className="m-0 text-[15px] leading-relaxed">{body}</p>
    </div>
  );
  const r = day ? dailyReading(lib, chart, now, locale, day.lines) : null;
  const left = pass.active?.daysLeft ?? 0;
  const dateLine = `${weekdayOf(new Date(`${today}T12:00:00Z`), "UTC", locale)} ${formatDate(today, "UTC", locale)}`;

  return (
    <section aria-labelledby="zw-day" className="flex max-w-[560px] flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{t("app.chart.day_eyebrow")}</p>
        <h2 id="zw-day" className="m-0 font-display text-[26px] font-medium">{t("app.chart.day_title", { palace: palaceOf(now.day.branch) })}</h2>
        <span className="text-[13.5px] text-haze">{dateLine}</span>
      </div>
      {strip.length ? (
        <ol aria-label={t("app.chart.week_label")} className="m-0 flex list-none gap-1.5 p-0">
          {strip.map((d, i) => (
            <li key={d.date} className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl px-0.5 py-2 text-xs ${i === 0 ? "border-[1.5px] border-accent bg-[#111A2E]" : "border border-nebula bg-[#0B1020]"}`}>
              <span className="text-haze">{weekdayOf(new Date(`${d.date}T12:00:00Z`), "UTC", locale).slice(0, 3)}</span>
              <span className="text-[15px]">{d.date.slice(8)}</span>
              <span className="max-w-full truncate px-1 font-mono text-[8.5px] uppercase text-haze">{palaceOf(d.branch)}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {pass.active ? (
        r ? (
          <>
            <div className="flex flex-col gap-3 rounded-[18px] border border-gold/45 bg-[#0B1020] p-4">
              {part(t("app.chart.lean_on"), r.focus)}
              {r.help ? part(t("app.chart.help"), r.help.text, r.help, "lu") : null}
              {r.watch ? part(t("app.chart.go_easy"), r.watch.text, r.watch, "ji") : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="m-0 text-[13px] text-haze">{left <= 1 ? t("app.chart.pass_last") : t("app.chart.pass_left", { n: String(left) })}</p>
              {tg ? null : <button
                type="button"
                disabled={saved}
                onClick={() => {
                  const land = (l: ReadingLine | null) => (l ? { star: l.star, palace: l.palace } : null);
                  void postJson("/api/ziwei/journal", { kind: "day", period: today, localDay: today, data: { palace: r.palace, branch: r.branch, help: land(r.help), watch: land(r.watch) } }).then((res) => setSaved(res.ok));
                }}
                className="btn-ghost min-h-10 px-4 text-sm"
              >
                {t(saved ? "app.chart.saved_day" : "app.chart.save_day")}
              </button>}
            </div>
          </>
        ) : null
      ) : back && !offer ? (
        <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{t("app.chart.pass_waiting")}</p>
      ) : offer ? (
        <div className="flex flex-col gap-3 rounded-[18px] border border-nebula bg-ink p-4">
          {back ? <p role="status" className="m-0 text-sm text-moon">{t("app.chart.pass_waiting")}</p> : null}
          <p className="m-0 text-[15px] leading-relaxed">{t("app.chart.day_intro")}</p>
          <span className="text-[13px] font-semibold text-haze">{t("app.chart.pass_choose")}</span>
          <div role="radiogroup" aria-label={t("app.chart.pass_choose")} className="glass grid grid-cols-2 gap-0.5 rounded-full p-[3px]">
            {(["d14", "d30"] as const).filter((l) => offer.prices[l] !== null).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={l === chosen} onClick={() => setLength(l)} className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${l === chosen ? "glass-lens" : "bg-transparent"}`}>
                {t(l === "d14" ? "app.chart.pass_d14" : "app.chart.pass_d30")}
              </button>
            ))}
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed text-haze">{t("app.chart.pass_note")}</p>
          {price !== null ? (
            <div className="flex justify-between text-sm text-haze">
              <span>{t(chosen === "d14" ? "app.chart.pass_name_d14" : "app.chart.pass_name_d30")}</span>
              <span className="text-moon">{tg ? tg.priceText(price) : formatMoney(price, offer.currency)}</span>
            </div>
          ) : null}
          {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
          <button type="button" disabled={busy || price === null} onClick={() => void buy()} className="btn-primary min-h-12">{t("app.chart.pass_buy")}</button>
        </div>
      ) : null}
    </section>
  );
}
