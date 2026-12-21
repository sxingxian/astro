import { auxStarText, mainStarText, mutagenText, palaceStarsLine, palaceText, starGroup, starInPalaceText, ziweiLibrary, type ZiweiLibrary } from "@astro/meanings/ziwei";
import { BRANCH_ZH, BRANCHES, BRIGHTNESS_ZH, BUREAU_ZH, findPatterns, MUTAGEN_ZH, MUTAGENS, PALACE_ZH, STEM_ZH, type Branch, type ChartPalace, type Mutagen, type PatternKey, type StarPlacement, type ZiweiChart, withReference } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { useSession } from "../session";
import { hourName } from "./compute";
import { FullReading } from "./FullReading";
import { Patterns } from "./Patterns";

export type Lang = "en" | "zh";

// Where each branch sits on the classic square (row, column), 巳 top left, going clockwise.
export const SPOT: Record<Branch, [number, number]> = {
  si: [1, 1], wu: [1, 2], wei: [1, 3], shen: [1, 4], you: [2, 4], xu: [3, 4],
  hai: [4, 4], zi: [4, 3], chou: [4, 2], yin: [4, 1], mao: [3, 1], chen: [2, 1]
};

/** The four transformation chips: Abundance filled, Power outlined, Recognition quiet, Friction dashed gold. */
export const MUTAGEN_CHIP: Record<Mutagen, string> = {
  lu: "bg-accent text-night",
  quan: "border border-moon text-moon",
  ke: "border border-muted text-haze",
  ji: "border border-dashed border-gold text-gold"
};

export function MutagenChip({ m, className = "" }: { m: Mutagen; className?: string }) {
  return <span aria-hidden="true" className={`inline-block rounded px-[3px] py-[2px] text-[10px] leading-none ${MUTAGEN_CHIP[m]} ${className}`}>{MUTAGEN_ZH[m]}</span>;
}

// The library's "pinyin" field is the star's own name: "Zi Wei" in English, "紫微" in 中文.
const starLabel = (lib: ZiweiLibrary, s: StarPlacement<string>, main: boolean) => (main ? mainStarText(lib, s.star as never) : auxStarText(lib, s.star as never)).pinyin;

function Cell({ p, lib, lang, selected, life, lit, mark, onPick }: { p: ChartPalace; lib: ZiweiLibrary; lang: Lang; selected: boolean; life: boolean; lit: boolean; mark: string | null; onPick: () => void }) {
  const { t } = useSession();
  const name = palaceText(lib, p.palace).name;
  const other = lang === "zh" ? palaceText(ziweiLibrary("en"), p.palace).name : PALACE_ZH[p.palace];
  const shown = [...p.main.map((s) => ({ s, main: true })), ...p.aux.filter((s) => s.mutagen).map((s) => ({ s, main: false }))];
  const [r, c] = SPOT[p.branch];
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t("app.chart.palace_aria", { palace: name })}
      onClick={onPick}
      style={{ gridRow: r, gridColumn: c }}
      className={`flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-[10px] px-1.5 pb-1 pt-1.5 text-left text-moon lg:px-2.5 lg:pt-2 ${selected ? "border-[1.5px] border-accent bg-[#111A2E]" : life ? "border border-gold/70 bg-[#0B1020]" : "border border-nebula bg-[#0B1020]"}${lit ? " shadow-[0_0_0_2px_var(--color-ok)]" : ""}`}
    >
      <span className="flex items-baseline justify-between gap-0.5">
        <span className="truncate font-mono text-[8.5px] uppercase text-haze lg:text-[11px] lg:tracking-[0.06em]">{name}</span>
        <span className="flex-none text-[10px] text-muted lg:text-[11px]">{other}</span>
      </span>
      <span className="flex flex-1 flex-col gap-px">
        {shown.map(({ s, main }) => (
          <span key={s.star} className={`flex flex-wrap items-baseline leading-[1.35] ${main ? "text-[13px] lg:text-[15px]" : "text-[11px] text-haze lg:text-[13px]"}`}>
            <span className="whitespace-nowrap">{starLabel(lib, s, main)}</span>
            {s.brightness ? <span className="ml-px text-[9px] text-muted lg:text-[10px]">{BRIGHTNESS_ZH[s.brightness]}</span> : null}
            {s.mutagen ? <MutagenChip m={s.mutagen} className="ml-0.5" /> : null}
          </span>
        ))}
        {p.main.length === 0 ? <span className="text-[10.5px] leading-tight text-muted">{t("app.chart.empty")}</span> : null}
      </span>
      <span className="flex items-center justify-between gap-0.5">
        <span className="text-[10px] text-muted lg:text-[11px]">{STEM_ZH[p.stem]}{BRANCH_ZH[p.branch]}{p.body ? " 身" : ""}</span>
        {mark ? <span className="rounded bg-accent px-[3px] py-px font-mono text-[8.5px] uppercase text-night lg:text-[10px]">{mark}</span> : null}
      </span>
    </button>
  );
}

/** What a chart's timing marks: a Zi Wei request on the Desk has the decade and year it was asked with, no month. */
export type ChartNow = Pick<Timing, "decade" | "year"> & { month?: Timing["month"]; lunar?: Timing["lunar"] };

/** Only on the person's own chart: their first name, and whether the hour came from sun time (null: not known here). */
export interface ChartOwner {
  firstName: string | null;
  sunTime: boolean | null;
}

type View = "simple" | "detailed";
const VIEW_KEY = "astro.chart.view";
// A light per-device choice; storage can be missing or refuse (private mode), so both sides are guarded.
const readView = (): View => {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "detailed" ? "detailed" : "simple";
  } catch {
    return "simple";
  }
};
const keepView = (v: View) => {
  try {
    window.localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* not kept: the switch still works for this visit */
  }
};

// The detailed chart recasts the chart with the engine, so it loads only when someone picks it.
const DetailView = lazy(() => import("./DetailGrid"));

const pill = (on: boolean) => `min-h-8 rounded-full px-2.5 ${on ? "border border-accent bg-ink text-moon" : "border border-nebula bg-transparent text-haze"}`;

/** The selected palace in words: its name, stars and meanings, and the timing that runs through it. */
export function PalaceWords({ chart, p, lib, lang, now }: { chart: ZiweiChart; p: ChartPalace; lib: ZiweiLibrary; lang: Lang; now: ChartNow | null }) {
  const { t } = useSession();
  const sel = p;
  const selName = palaceText(lib, sel.palace).name;
  // The star group (星系) this palace is read by. A pair is read as one; an empty palace reads the stars across.
  const group = starGroup(lib, chart, sel.branch);
  const groupText = group.pairText ?? (group.borrowed && group.stars.length === 1 ? (starInPalaceText(lib, group.stars[0]!, sel.palace)?.text ?? null) : null);
  return (
    <>
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 className="m-0 text-[19px] font-semibold">{selName} <span className="text-base font-normal text-haze">{lang === "zh" ? palaceText(ziweiLibrary("en"), sel.palace).name : PALACE_ZH[sel.palace]}</span></h2>
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-haze">{STEM_ZH[sel.stem]}{BRANCH_ZH[sel.branch]}</span>
      </div>
      <p className="m-0 text-[13px] text-accent">{palaceStarsLine(lib, chart, sel.branch, lang)}</p>
      <p className="m-0 text-sm leading-relaxed text-haze">{palaceText(lib, sel.palace).short}</p>
      {groupText ? (
        <div className="flex flex-col gap-1">
          <h3 className="m-0 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-accent">{t("app.chart.star_group")}</h3>
          <p className="m-0 text-[14.5px] leading-relaxed">{groupText}</p>
        </div>
      ) : null}
      {sel.main.map((s) => {
        const star = mainStarText(lib, s.star);
        // A pair's own meaning replaces each star's (written for the pair); a single star keeps its own.
        const text = group.pairText ? undefined : starInPalaceText(lib, s.star, sel.palace)?.text;
        return (
          <div key={s.star} className="flex flex-col gap-1">
            <h3 className="m-0 text-sm font-semibold">
              {lang === "zh" ? star.pinyin : `${star.pinyin} · ${star.name}`}
              {s.brightness ? <span className="font-normal text-haze"> ({lib.labels.brightness[s.brightness]})</span> : null}
              {s.mutagen ? <span className="font-normal text-haze"> · {mutagenText(lib, s.mutagen).name}</span> : null}
            </h3>
            {text ? <p className="m-0 text-[14.5px] leading-relaxed">{text}</p> : null}
            {s.brightness === "xian" || s.brightness === "bu" ? <p className="m-0 text-[13px] leading-relaxed text-haze">{star.dim}</p> : null}
          </div>
        );
      })}
      {sel.main.length === 0 && !groupText ? <p className="m-0 text-[14.5px] leading-relaxed">{palaceText(lib, sel.palace).about}</p> : null}
      {sel.aux.filter((s) => s.mutagen).map((s) => (
        <p key={s.star} className="m-0 text-[13px] leading-relaxed text-haze">
          <MutagenChip m={s.mutagen!} className="mr-1" />
          {auxStarText(lib, s.star).pinyin}{lang === "en" ? ` · ${auxStarText(lib, s.star).name}` : ""}: {auxStarText(lib, s.star).about}
        </p>
      ))}
      {now && sel.branch === now.decade.branch ? <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.decade_line", { from: String(now.decade.range[0]), to: String(now.decade.range[1]) })}</p> : null}
      {now && sel.branch === now.year.branch ? <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.year_line")}</p> : null}
      {now?.month && sel.branch === now.month.branch ? <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.month_line")}</p> : null}
    </>
  );
}

/** The decade, year and month markers per branch, in the app's language. */
export function useMarks(now: ChartNow | null): Partial<Record<Branch, string[]>> {
  const { t } = useSession();
  const marks: Partial<Record<Branch, string[]>> = {};
  if (now) {
    (marks[now.decade.branch] ??= []).push(t("app.chart.mark_decade"));
    (marks[now.year.branch] ??= []).push(t("app.chart.mark_year"));
    if (now.month) (marks[now.month.branch] ??= []).push(t("app.chart.mark_month"));
  }
  return marks;
}

export const MutagenLegend = ({ lib }: { lib: ZiweiLibrary }) => (
  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-haze">
    {MUTAGENS.map((m) => (
      <span key={m}>
        <MutagenChip m={m} className="mr-1" />
        {mutagenText(lib, m).name}
      </span>
    ))}
  </div>
);

/**
 * Z2 / Z4 / E1: the twelve palaces on the classic square, the centre, the legend and the selected palace in words,
 * as the simple chart or (when picked, remembered on this device) the detailed one.
 */
export function ChartGrid({ chart: given, now, owner, deeper = null }: { chart: ZiweiChart; now: ChartNow | null; owner?: ChartOwner; deeper?: ReactNode }) {
  const { t } = useSession();
  // A chart saved or sealed under older rules (e.g. an earlier reading request on the Desk) shown under today's.
  const chart = useMemo(() => withReference(given), [given]);
  const [lang, setLang] = useState<Lang>(t.locale === "zh" ? "zh" : "en");
  const [view, setView] = useState<View>(readView);
  const lib = ziweiLibrary(lang);
  const [pick, setPick] = useState<Branch>(chart.lifeBranch);
  const at = (b: Branch) => chart.palaces[BRANCHES.indexOf(b)]!;
  const marks = useMarks(now);
  const sel = at(pick);
  const life = at(chart.lifeBranch);
  const lifeStars = life.main.map((s) => mainStarText(ziweiLibrary("zh"), s.star).pinyin).join(" ");
  const found = useMemo(() => findPatterns(chart), [chart]);
  const [lit, setLit] = useState<PatternKey | null>(null);
  const litSet = new Set(found.find((x) => x.key === lit)?.palaces ?? []);
  const patterns = (
    <>
      <FullReading chart={chart} lib={lib} lang={lang} patterns={found} />
      {deeper}
      <Patterns chart={chart} found={found} lib={lib} lang={lang} lit={lit} onLight={setLit} />
    </>
  );
  const choose = (v: View) => {
    setView(v);
    keepView(v);
  };

  const controls = (
    <div className="flex items-center justify-between gap-2">
      <div role="group" aria-label={t("app.chart.view_label")} className="flex gap-1 text-xs">
        {(["simple", "detailed"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)} className={pill(view === v)}>
            {t(`app.chart.view_${v}`)}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t("app.chart.lang_label")} className="flex gap-1 text-xs">
        {(["en", "zh"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={pill(lang === l)}>
            {l === "en" ? "EN" : "中文"}
          </button>
        ))}
      </div>
    </div>
  );
  const words = <PalaceWords chart={chart} p={sel} lib={lib} lang={lang} now={now} />;

  const simple = (note: ReactNode = null) => (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="flex flex-col gap-3">
        {controls}
        {note}
        <div data-zw-grid className="grid grid-cols-4 grid-rows-[repeat(4,104px)] gap-1 lg:grid-rows-[repeat(4,144px)] lg:gap-1.5">
          {chart.palaces.map((p) => (
            <Cell key={p.branch} p={p} lib={lib} lang={lang} selected={p.branch === pick} life={p.branch === chart.lifeBranch} lit={litSet.has(p.branch)} mark={marks[p.branch] ? `${marks[p.branch]![0]}${marks[p.branch]!.length > 1 ? ` +${marks[p.branch]!.length - 1}` : ""}` : null} onPick={() => setPick(p.branch)} />
          ))}
          <div className="col-[2/4] row-[2/4] flex flex-col justify-center gap-1.5 rounded-xl border border-gold/45 bg-[#0B1020] p-2.5 text-center">
            <span className="text-xl tracking-[0.08em] text-gold">命 · {lifeStars || "—"}</span>
            <span className="text-xs leading-snug text-haze">
              {t("app.chart.life_in", { branch: BRANCH_ZH[chart.lifeBranch] })}
              <br />
              {t("app.chart.body_in", { branch: BRANCH_ZH[chart.bodyBranch] })}
            </span>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-haze">{lib.labels.bureau[chart.bureau]}{lang === "en" ? ` · ${BUREAU_ZH[chart.bureau]}` : ""}</span>
            <span className="text-[11.5px] leading-snug text-moon">{t("app.chart.year_hour", { year: `${STEM_ZH[chart.yearStem]}${BRANCH_ZH[chart.yearBranch]}`, hour: hourName(chart.hour).split(" ")[0]! })}</span>
          </div>
        </div>
        <MutagenLegend lib={lib} />
        {patterns}
      </div>

      <section aria-live="polite" className="flex flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4 lg:sticky lg:top-10 lg:p-5">
        {words}
      </section>
    </div>
  );

  if (view === "simple") return simple();
  return (
    <Suspense fallback={simple()}>
      <DetailView chart={chart} now={now} owner={owner ?? null} lang={lang} pick={pick} onPick={setPick} marks={marks} lit={litSet} patterns={patterns} controls={controls} words={words} simple={simple} />
    </Suspense>
  );
}
