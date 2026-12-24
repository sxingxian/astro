import { formatDate } from "@astro/copy/dates";
import { monthlyReading, mutagenText, palaceText, ziweiLibrary, zwNames, type ReadingLine } from "@astro/meanings/ziwei";
import { BRANCHES, BRANCH_ZH, PALACE_ZH, STEM_ZH, type Mutagen, type ZiweiChart } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { useEffect, useRef } from "react";
import { ShareButton } from "@/components/share/ShareButton";
import { postJson } from "@/lib/client";
import { useSession } from "../session";
import { MutagenChip, SPOT } from "./ChartGrid";

/** The lunar months' own names, shown in the middle of the share image. */
const MONTH_ZH = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];

/** Z3: this lunar month's palace, then Focus, Help (the month's 化禄) and Watch (its 化忌). Text from the library only. */
/** `share`: off for a chart kept for someone else (Part 6): their month isn't the person's to share. */
export function MonthReading({ chart, month, save = false, share: canShare = true, folded = false }: { chart: ZiweiChart; month: { timing: Timing; from: string; to: string }; save?: boolean; share?: boolean; /** Beside the chart: on phones, what helps and what to watch open with a tap. */ folded?: boolean }) {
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
  const N = zwNames(lib, locale);
  const starName = (s: ReadingLine["star"]) => N.star(s);

  // The share image: this month's palace on a plain square, its stars and where 禄 and 忌 land. Nothing about the birth.
  const starsOf = (branch: typeof p.branch) => chart.palaces.find((x) => x.branch === branch)!.main.map((s) => N.star(s.star)).join(" · ");
  const opposite = BRANCHES[(BRANCHES.indexOf(p.branch) + 6) % 12]!;
  const landing = (m: Mutagen, l: ReadingLine | null) => (l ? [{ mark: m as "lu" | "ji", text: `${mutagenText(lib, m).name} → ${palaceText(lib, l.palace).name}` }] : []);
  const dates = t(lunar.leap ? "app.chart.month_dates_leap" : "app.chart.month_dates", { month: String(lunar.month), from: formatDate(month.from, "UTC", locale), to: formatDate(month.to, "UTC", locale) });
  const share = {
    label: t("app.share.zw_label"),
    date: dates,
    positions: [],
    question: null,
    lines: [],
    verified: false,
    host: window.location.host,
    copy: { invite: t("app.share.zw_invite"), fair: "" },
    ziwei: {
      spot: SPOT[p.branch],
      cellTop: PALACE_ZH[r.palace],
      cellSub: locale === "zh" ? `${STEM_ZH[p.stem]}${BRANCH_ZH[p.branch]}` : palace.toUpperCase(),
      month: `${lunar.leap ? "闰" : ""}${MONTH_ZH[lunar.month - 1] ?? ""}`,
      monthSub: t(lunar.leap ? "app.share.zw_month_leap" : "app.share.zw_month", { month: String(lunar.month) }),
      title: locale === "zh" ? PALACE_ZH[r.palace] : palace,
      titleAlt: locale === "zh" ? `${STEM_ZH[p.stem]}${BRANCH_ZH[p.branch]}` : PALACE_ZH[r.palace],
      stars: starsOf(p.branch) || t("app.share.zw_borrow", { stars: starsOf(opposite) }),
      chips: [...landing("lu", r.help), ...landing("ji", r.watch)],
      lines: [
        { label: t("app.chart.focus"), text: r.focus },
        ...(r.help ? [{ label: t("app.chart.help"), text: r.help.text }] : []),
        ...(r.watch ? [{ label: t("app.chart.watch"), text: r.watch.text }] : [])
      ]
    }
  };

  // English only: the same image with English names in front and Chinese small underneath (tick "Chinese names" off).
  const plain = {
    ...share,
    label: t("app.share.zw_label_plain"),
    ziwei: {
      ...share.ziwei,
      cellTop: palace,
      cellSub: PALACE_ZH[r.palace],
      month: t(lunar.leap ? "app.share.zw_month_short_leap" : "app.share.zw_month_short", { month: String(lunar.month) }),
      monthSub: share.ziwei.month,
      titleAlt: ""
    }
  };

  const part = (title: string, body: string, m?: Mutagen, line?: ReadingLine | null) => (
    <div className="flex flex-col gap-1">
      <h3 className="eyebrow text-accent">{title}</h3>
      {line ? <p className="m-0 text-[13px] text-haze">{m ? <MutagenChip m={m} className="mr-1.5" /> : null}{t("app.chart.lands_on", { star: starName(line.star), palace: palaceText(lib, line.palace).name })}</p> : null}
      <p className="m-0 text-[15px] leading-relaxed">{body}</p>
    </div>
  );

  return (
    <section aria-labelledby="zw-month" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="zw-month" className="m-0 font-display text-[30px] font-light leading-tight">{t("app.chart.month_title", { palace })}</h2>
        <span className="text-[15px] text-haze">{dates}</span>
      </div>
      <p className="m-0 text-[17px] leading-relaxed">{r.focus}</p>
      <details className="fold" open={!folded || window.matchMedia("(min-width: 1024px)").matches}>
        <summary>{t("app.chart.month_more")}</summary>
        <div className="flex flex-col gap-4 pt-2">
          <p className="m-0 text-[15px] leading-relaxed text-haze">{r.stars}</p>
          {r.help ? part(t("app.chart.help"), r.help.text, "lu", r.help) : null}
          {r.watch ? part(t("app.chart.watch"), r.watch.text, "ji", r.watch) : null}
        </div>
      </details>
      {canShare ? <ShareButton
        input={share}
        day={`${lunar.year}-${String(lunar.month).padStart(2, "0")}`}
        name="astro-month"
        hasQuestion={false}
        hasLines
        label={t("app.share.zw_button")}
        copy={{ title: t("app.share.zw_title"), lines: t("app.share.zw_lines"), linesNote: t("app.share.zw_lines_note"), privateNote: t("app.share.zw_private") }}
        alt={locale === "zh" ? undefined : { label: t("app.share.zw_cn"), note: t("app.share.zw_cn_note"), input: plain }}
      /> : null}
    </section>
  );
}
