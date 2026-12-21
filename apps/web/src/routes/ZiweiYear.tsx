import { auxStarText, mainStarText, mutagenText, palaceText, starGroup, ziweiLibrary } from "@astro/meanings/ziwei";
import { BRANCH_ZH, BRANCHES, MAIN_STARS, MUTAGENS, STEM_ZH, STEMS, type Branch, type Star, type ZiweiChart } from "@astro/ziwei";
import { timing } from "@astro/ziwei/engine";
import { useMemo, useState } from "react";
import { localTimeZone } from "@/lib/client";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { MutagenChip } from "../ziwei/ChartGrid";
import { localToday, monthNow, yearAhead } from "../ziwei/compute";
import { MonthReading } from "../ziwei/MonthReading";

// Part 5, board R4: the year ahead (流年), free for accounts, from the saved chart alone. Last year, this year and next.

interface Me {
  profile: { chart: ZiweiChart } | null;
}
interface Ask {
  state: string;
  prices: Record<string, number | null>;
}

const MONTH_ZH = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"];
const isMain = (s: Star) => (MAIN_STARS as readonly string[]).includes(s);

export default function ZiweiYear() {
  const { t, user } = useSession();
  useTitle(t("app.chart.year_meta"));
  // ?person=<id>: the year ahead of a chart kept for someone else (Part 6), with no paid-reading link.
  const personId = new URLSearchParams(window.location.search).get("person");
  const { data: me, error } = useData<Me>(user && !personId ? "/api/ziwei/me" : null);
  const { data: kept, error: keptError } = useData<{ people: { id: string; label: string; chart: ZiweiChart }[] }>(user && personId ? "/api/ziwei/people" : null);
  const { data: ask } = useData<Ask>(user && !personId ? "/api/ziwei/ask" : null);
  const other = personId ? (kept?.people.find((p) => p.id === personId) ?? null) : null;
  const chart = personId ? (other?.chart ?? null) : (me?.profile?.chart ?? null);
  const tz = user?.timeZone ?? localTimeZone();
  const today = localToday(tz);
  const current = useMemo(() => {
    try {
      return chart ? timing(chart, today).lunar.year : null;
    } catch {
      return null;
    }
  }, [chart, today]);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked ?? current;
  const ahead = useMemo(() => {
    try {
      return chart && year ? yearAhead(chart, year) : null;
    } catch {
      return null;
    }
  }, [chart, year]);
  const [month, setMonth] = useState<number | null>(null);
  const opened = useMemo(() => {
    const m = ahead?.months.find((x) => x.month === month);
    try {
      return chart && m ? monthNow(chart, m.date) : null;
    } catch {
      return null;
    }
  }, [ahead, month, chart]);

  if (!user) {
    return (
      <div data-page className="flex page-narrow flex-col gap-3">
        <h1 className="m-0 text-[19px] font-semibold">{t("app.chart.signup_title")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.chart.signup_body")}</p>
        <a href="/sign-up" className="btn-primary self-start px-6">{t("app.chart.signup")}</a>
      </div>
    );
  }
  if (error || keptError) return <Failed error={error ?? keptError} />;
  if (personId ? !kept : !me) return <Loading />;
  if (!chart || !current || !ahead || !year) {
    return (
      <div data-page className="flex page-narrow flex-col gap-3">
        <p className="m-0 text-sm text-haze">{t("app.chart.ask_no_chart")}</p>
        <a href="/chart" className="btn-primary self-start px-6">{t("app.chart.build")}</a>
      </div>
    );
  }

  const lang = t.locale === "zh" ? "zh" : "en";
  const lib = ziweiLibrary(lang);
  const at = (b: Branch) => chart.palaces[BRANCHES.indexOf(b)]!;
  const pName = (b: Branch) => palaceText(lib, at(b).palace).name;
  const sName = (s: Star) => (isMain(s) ? mainStarText(lib, s as never) : auxStarText(lib, s as never)).pinyin;
  const where = (s: Star) => chart.palaces.find((p) => p.main.some((x) => x.star === s) || p.aux.some((x) => x.star === s))!;
  const y = ahead.timing.year;
  const d = ahead.timing.decade;
  const group = starGroup(lib, chart, y.branch);
  // 1984 was 甲子: the sexagenary year by arithmetic, no engine call per button.
  const label = (n: number) => `${n} ${STEM_ZH[STEMS[(((n - 4) % 10) + 10) % 10]!]}${BRANCH_ZH[BRANCHES[(((n - 4) % 12) + 12) % 12]!]}`;
  const selling = year === current && ask && (ask.state === "open" || ask.state === "limit") && ask.prices.year != null;
  const card = "flex flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4 lg:p-5";

  return (
    <div data-page className="flex page-narrow flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{other ? `${t("app.chart.people_chart_title", { name: other.label })} · ` : ""}{t("app.chart.year_eyebrow")}</p>
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.chart.year_title", { year: label(year) })}</h1>
      </div>
      <div role="group" aria-label={t("app.chart.year_pick")} className="flex gap-2">
        {[current - 1, current, current + 1].map((n) => (
          <button key={n} type="button" aria-pressed={n === year} onClick={() => (setPicked(n), setMonth(null))} className={`min-h-10 rounded-full border px-4 text-sm ${n === year ? "border-accent bg-accent/12 text-moon" : "border-nebula text-haze"}`}>
            {label(n)}
          </button>
        ))}
      </div>

      <section className={card} aria-labelledby="zy-runs">
        <h2 id="zy-runs" className="eyebrow">{t("app.chart.year_runs")}</h2>
        <p className="m-0 text-[19px] font-medium">
          {pName(y.branch)} <span lang="zh" className="text-[15px] text-muted">{BRANCH_ZH[y.branch]}</span>
          <span className="ml-2 text-[15px] font-normal text-accent">{group.stars.map((s) => mainStarText(lib, s).pinyin).join(lang === "zh" ? "、" : " · ")}</span>
        </p>
        <p className="m-0 text-[14.5px] leading-relaxed">{lib.timing.yearFocus[at(y.branch).palace]}</p>
        <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.year_decade", { from: String(d.range[0]), to: String(d.range[1]), palace: pName(d.branch) })}</p>
      </section>

      <section className={card} aria-labelledby="zy-four">
        <h2 id="zy-four" className="eyebrow">{t("app.chart.year_four")}</h2>
        {MUTAGENS.map((m) => {
          const p = where(y.mutagens[m]);
          return (
            <div key={m} className="flex flex-col gap-1 border-t border-nebula pt-2.5 first-of-type:border-t-0 first-of-type:pt-0">
              <span className="flex items-center gap-2 text-[13px] text-haze">
                <MutagenChip m={m} /> {mutagenText(lib, m).name} · {t("app.chart.year_on", { star: sName(y.mutagens[m]), palace: palaceText(lib, p.palace).name })}
              </span>
              <span className="text-[14px] leading-relaxed">{lib.timing.mutagenInPalace[m][p.palace]}</span>
            </div>
          );
        })}
      </section>

      <section className={card} aria-labelledby="zy-months">
        <h2 id="zy-months" className="eyebrow">{t("app.chart.year_months")}</h2>
        <p className="m-0 text-[13px] text-haze">{t("app.chart.year_months_hint")}</p>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {ahead.months.map((m) => (
            <button
              key={m.month}
              type="button"
              aria-pressed={m.month === month}
              aria-label={t("app.chart.year_month_aria", { n: String(m.month), palace: pName(m.branch) })}
              onClick={() => setMonth(m.month === month ? null : m.month)}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border text-[11.5px] ${m.month === month ? "border-accent bg-accent/12 text-moon" : "border-nebula text-haze"}`}
            >
              <span lang="zh" className="text-[15px] text-moon">{MONTH_ZH[m.month - 1]}</span>
              {pName(m.branch)}
            </button>
          ))}
        </div>
      </section>
      {opened ? <MonthReading chart={chart} month={opened} share={!personId} /> : null}

      {selling ? (
        <section className="flex flex-col gap-2.5 rounded-[16px] border border-accent/35 bg-ink p-4">
          <p className="m-0 text-[14px] leading-relaxed">{t("app.chart.year_deeper")}</p>
          <a href="/chart/ask?scope=year" className="btn-primary min-h-11 self-start px-5">{t("app.chart.year_deeper_btn")}</a>
        </section>
      ) : null}
    </div>
  );
}
