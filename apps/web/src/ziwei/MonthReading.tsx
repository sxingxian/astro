import { formatDate } from "@astro/copy/dates";
import { auxStarText, mainStarText, monthlyReading, palaceText, ziweiLibrary, type ReadingLine } from "@astro/meanings/ziwei";
import { BRANCH_ZH, MAIN_STARS, STEM_ZH, type Mutagen, type ZiweiChart } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { useEffect, useRef } from "react";
import { postJson } from "@/lib/client";
import { useSession } from "../session";
import { MutagenChip } from "./ChartGrid";

/** Z3: this lunar month's palace, then Focus, Help (the month's 化禄) and Watch (its 化忌). Text from the library only. */
export function MonthReading({ chart, month, save = false }: { chart: ZiweiChart; month: { timing: Timing; from: string; to: string }; save?: boolean }) {
  const { t } = useSession();
  const locale = t.locale === "zh" ? "zh" : "en";
  const lib = ziweiLibrary(locale);
  const r = monthlyReading(lib, chart, month.timing, locale);
  const palace = palaceText(lib, r.palace).name;
  const { lunar } = month.timing;
  const p = chart.palaces.find((x) => x.branch === r.branch)!;
  // Accounts: this lunar month's reading goes into the Journal once (keys only; saving again changes nothing).
  const saved = useRef("");
  const period = `${lunar.year}-${String(lunar.month).padStart(2, "0")}${lunar.leap ? "L" : ""}`;
  useEffect(() => {
    if (!save || saved.current === period) return;
    saved.current = period;
    const land = (l: ReadingLine | null) => (l ? { star: l.star, palace: l.palace } : null);
    void postJson("/api/ziwei/journal", { kind: "month", period, localDay: month.from, data: { palace: r.palace, branch: r.branch, help: land(r.help), watch: land(r.watch), lunar: { month: lunar.month, leap: lunar.leap } } });
  }, [save, period, month.from, r.palace, r.branch, r.help, r.watch, lunar.month, lunar.leap]);
  const starName = (s: ReadingLine["star"]) => ((MAIN_STARS as readonly string[]).includes(s) ? mainStarText(lib, s as never) : auxStarText(lib, s as never)).pinyin;

  const part = (title: string, body: string, m?: Mutagen, line?: ReadingLine | null) => (
    <div className="flex flex-col gap-1">
      <h3 className="eyebrow text-accent">{title}</h3>
      {line ? <p className="m-0 text-[13px] text-haze">{m ? <MutagenChip m={m} className="mr-1.5" /> : null}{t("app.chart.lands_on", { star: starName(line.star), palace: palaceText(lib, line.palace).name })}</p> : null}
      <p className="m-0 text-[15px] leading-relaxed">{body}</p>
    </div>
  );

  return (
    <section aria-labelledby="zw-month" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{t("app.chart.month_eyebrow")}</p>
        <h2 id="zw-month" className="m-0 font-display text-[26px] font-medium">{t("app.chart.month_title", { palace })}</h2>
        <span className="text-[13.5px] text-haze">
          {t(lunar.leap ? "app.chart.month_dates_leap" : "app.chart.month_dates", { month: String(lunar.month), from: formatDate(month.from, "UTC", locale), to: formatDate(month.to, "UTC", locale) })}
        </span>
      </div>
      <div className="flex items-center gap-3.5 rounded-[18px] border border-gold/45 bg-[#0B1020] p-3.5">
        <div aria-hidden="true" className="flex h-[104px] w-[84px] flex-none flex-col justify-between rounded-[10px] border-[1.5px] border-accent bg-[#111A2E] p-1.5">
          <span className="truncate font-mono text-[9px] uppercase tracking-[0.06em] text-haze">{palace}</span>
          <span className="text-[11px] leading-tight text-moon">{p.main.map((s) => mainStarText(lib, s.star).pinyin).join(" ") || t("app.chart.empty")}</span>
          <span className="text-[10px] text-muted">{STEM_ZH[p.stem]}{BRANCH_ZH[p.branch]}</span>
        </div>
        <p className="m-0 text-sm leading-relaxed">{r.stars}</p>
      </div>
      {part(t("app.chart.focus"), r.focus)}
      {r.help ? part(t("app.chart.help"), r.help.text, "lu", r.help) : null}
      {r.watch ? part(t("app.chart.watch"), r.watch.text, "ji", r.watch) : null}
    </section>
  );
}
