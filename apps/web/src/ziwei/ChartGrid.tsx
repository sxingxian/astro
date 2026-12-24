import { auxStarText, mainStarText, mutagenText, palaceStarsLine, palaceText, starGroup, starInPalaceText, ziweiLibrary, zwNames, type ZiweiLibrary, type ZiweiNames } from "@astro/meanings/ziwei";
import { BRANCHES, findPatterns, MUTAGEN_ZH, MUTAGENS, type Branch, type ChartPalace, type Mutagen, type PatternKey, type ZiweiChart, withReference } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { useSession } from "../session";
import { PageHead } from "../shell/PageHead";
import { useHold } from "../Whole";
import { FullReading } from "./FullReading";
import { Patterns } from "./Patterns";

export type Lang = "en" | "zh";

// Where each branch sits on the classic square (row, column), 巳 top left, going clockwise.
export const SPOT: Record<Branch, [number, number]> = {
  si: [1, 1], wu: [1, 2], wei: [1, 3], shen: [1, 4], you: [2, 4], xu: [3, 4],
  hai: [4, 4], zi: [4, 3], chou: [4, 2], yin: [4, 1], mao: [3, 1], chen: [2, 1]
};

/** The detailed chart's code downloading: a screen opens once it's here; switching to it later shows the simple one meanwhile. */
function Detailing({ children }: { children: ReactNode }) {
  useHold(true);
  return children;
}

/** The four transformation chips: Abundance filled, Power outlined, Recognition quiet, Friction dashed gold. */
export const MUTAGEN_CHIP: Record<Mutagen, string> = {
  lu: "bg-accent text-night",
  quan: "border border-moon text-moon",
  ke: "border border-muted text-haze",
  ji: "border border-dashed border-gold text-gold"
};

/** Mutagen letters in English (A, P, R, F) and characters in 中文; `lang` defaults to the app's language. */
const MUTAGEN_LETTER: Record<Mutagen, string> = { lu: "A", quan: "P", ke: "R", ji: "F" };
export function MutagenChip({ m, className = "", lang }: { m: Mutagen; className?: string; lang?: Lang }) {
  const { t } = useSession();
  const zh = (lang ?? (t.locale === "zh" ? "zh" : "en")) === "zh";
  return <span aria-hidden="true" className={`inline-block rounded px-[3px] py-[2px] text-[10px] leading-none ${MUTAGEN_CHIP[m]} ${className}`}>{zh ? MUTAGEN_ZH[m] : MUTAGEN_LETTER[m]}</span>;
}

function Cell({ p, lib, N, selected, month, lit, mark, onPick }: { p: ChartPalace; lib: ZiweiLibrary; N: ZiweiNames; selected: boolean; /** This month's palace: gold. */ month: boolean; lit: boolean; mark: string | null; onPick: () => void }) {
  const { t } = useSession();
  const name = palaceText(lib, p.palace).name;
  // 中文 shows the English palace name beside the Chinese; English shows English only.
  const other = N.lang === "zh" ? palaceText(ziweiLibrary("en"), p.palace).name : null;
  const shown = [...p.main.map((s) => ({ s, main: true })), ...p.aux.filter((s) => s.mutagen).map((s) => ({ s, main: false }))];
  const [r, c] = SPOT[p.branch];
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t("app.chart.palace_aria", { palace: name })}
      onClick={onPick}
      style={{ gridRow: r, gridColumn: c }}
      className={`flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-[10px] px-1.5 pb-1 pt-1.5 text-left text-moon lg:px-2.5 lg:pt-2 border ${selected ? "border-moon" : month ? "border-gold" : "border-[rgb(206_222_255/0.16)]"} ${month ? "bg-[#1C160B]" : selected ? "bg-[#1A1F32]" : "bg-[#0A0C16]"}${lit ? " shadow-[0_0_0_2px_var(--color-ok)]" : ""}`}
    >
      <span className="flex items-baseline justify-between gap-0.5">
        <span className="truncate text-[11px] text-haze lg:text-[13px]">{name}</span>
        {other ? <span className="flex-none text-[10px] text-muted lg:text-[11px]">{other}</span> : null}
      </span>
      <span className="flex flex-1 flex-col gap-px">
        {shown.map(({ s, main }) => (
          <span key={s.star} className={`flex flex-wrap items-baseline leading-[1.35] ${main ? "text-[13px] lg:text-[15px]" : "text-[11px] text-haze lg:text-[13px]"}`}>
            <span className="whitespace-nowrap">{N.star(s.star)}</span>
            {s.brightness ? <span className="ml-px text-[9px] text-muted lg:text-[10px]">{N.brightness(s.brightness)}</span> : null}
            {s.mutagen ? <MutagenChip m={s.mutagen} lang={N.lang} className="ml-0.5" /> : null}
          </span>
        ))}
        {p.main.length === 0 ? <span className="text-[10.5px] leading-tight text-muted">{t("app.chart.empty")}</span> : null}
      </span>
      <span className="flex items-center justify-between gap-0.5">
        <span className="flex min-w-0 items-baseline gap-1 text-[10px] text-muted lg:text-[11px]">
          <span className="min-w-0 truncate">{N.lang === "zh" ? N.stemBranch(p.stem, p.branch) : <><span className="lg:hidden">{N.branch(p.branch)}</span><span className="hidden lg:inline">{N.stemBranch(p.stem, p.branch)}</span></>}</span>
          {p.body ? <span className="flex-none text-gold">{N.lang === "zh" ? "身" : t("app.chart.body_mark")}</span> : null}
        </span>
        {mark ? <span className={`flex-none text-[10.5px] lg:text-[12px] ${month ? "text-gold" : "text-moon"}`}>{mark}</span> : null}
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

/** The selected palace in words: its name, stars and meanings, and the timing that runs through it. */
export function PalaceWords({ chart, p, lib, lang, now }: { chart: ZiweiChart; p: ChartPalace; lib: ZiweiLibrary; lang: Lang; now: ChartNow | null }) {
  const { t } = useSession();
  const N = zwNames(lib, lang);
  const sel = p;
  const selName = palaceText(lib, sel.palace).name;
  // The star group (星系) this palace is read by. A pair is read as one; an empty palace reads the stars across.
  const group = starGroup(lib, chart, sel.branch);
  const groupText = group.pairText ?? (group.borrowed && group.stars.length === 1 ? (starInPalaceText(lib, group.stars[0]!, sel.palace)?.text ?? null) : null);
  return (
    <>
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 className="m-0 text-[19px] font-semibold">{selName}{lang === "zh" ? <span className="text-base font-normal text-haze"> {palaceText(ziweiLibrary("en"), sel.palace).name}</span> : null}</h2>
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-haze">{N.stemBranch(sel.stem, sel.branch)}</span>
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
              {N.starFull(s.star)}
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
          <MutagenChip m={s.mutagen!} lang={lang} className="mr-1" />
          {N.starFull(s.star)}: {auxStarText(lib, s.star).about}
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

export const MutagenLegend = ({ lib, lang }: { lib: ZiweiLibrary; lang?: Lang }) => (
  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-haze">
    {MUTAGENS.map((m) => (
      <span key={m}>
        <MutagenChip m={m} lang={lang} className="mr-1" />
        {mutagenText(lib, m).name}
      </span>
    ))}
  </div>
);

/**
 * Z2 / Z4 / E1: the twelve palaces on the classic square, the centre, the legend and the selected palace in words,
 * as the simple chart or (when picked, remembered on this device) the detailed one.
 */
export function ChartGrid({ chart: given, now, owner, deeper = null, title, lead }: {
  chart: ZiweiChart; now: ChartNow | null; owner?: ChartOwner; deeper?: ReactNode;
  /** The screen's name, beside the Simple and Detailed words. */
  title?: string;
  /** What stands beside the simple chart until a palace is tapped (this month's reading), and the words that bring it back. */
  lead?: { label: string; body: ReactNode };
}) {
  const { t } = useSession();
  // A chart saved or sealed under older rules (e.g. an earlier reading request on the Desk) shown under today's.
  const chart = useMemo(() => withReference(given), [given]);
  const [lang, setLang] = useState<Lang>(t.locale === "zh" ? "zh" : "en");
  const [view, setView] = useState<View>(readView);
  const lib = ziweiLibrary(lang);
  const N = zwNames(lib, lang);
  const [picked, setPick] = useState<Branch | null>(lead ? null : chart.lifeBranch);
  const pick = picked ?? chart.lifeBranch;
  const at = (b: Branch) => chart.palaces[BRANCHES.indexOf(b)]!;
  const marks = useMarks(now);
  const sel = at(pick);
  const life = at(chart.lifeBranch);
  const lifeStars = life.main.map((s) => N.star(s.star)).join(lang === "zh" ? " " : " · ");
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

  const views = (
    <div role="group" aria-label={t("app.chart.view_label")} className={`flex ${title ? "" : "-mx-3"}`}>
      {(["simple", "detailed"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)} className="word-tab">
          {t(`app.chart.view_${v}`)}
        </button>
      ))}
    </div>
  );
  const controls = title ? <PageHead title={title}>{views}</PageHead> : views;
  const legend = (
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <MutagenLegend lib={lib} lang={lang} />
      <div role="group" aria-label={t("app.chart.lang_label")} className="-mr-3 ml-auto flex">
        {(["en", "zh"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className="word-tab text-[14px]">
            {l === "en" ? "EN" : "中文"}
          </button>
        ))}
      </div>
    </div>
  );
  const words = <PalaceWords chart={chart} p={sel} lib={lib} lang={lang} now={now} />;

  // Phones: the chart, what it says, then the rest. Desktop: what it says stands beside the chart and stays in view.
  const simple = (note: ReactNode = null) => (
    <div className="zw-page">
      <div className="flex flex-col gap-3">
        {controls}
        {note}
        <div data-zw-grid className="chart-type grid grid-cols-4 grid-rows-[repeat(4,104px)] gap-1 max-lg:-mx-2 lg:grid-rows-[repeat(4,144px)] lg:gap-1.5">
          {chart.palaces.map((p) => (
            <Cell key={p.branch} p={p} lib={lib} N={N} selected={p.branch === (lead ? picked : pick)} month={p.branch === now?.month?.branch} lit={litSet.has(p.branch)} mark={marks[p.branch] ? `${marks[p.branch]!.at(-1)}${marks[p.branch]!.length > 1 ? ` +${marks[p.branch]!.length - 1}` : ""}` : null} onPick={() => setPick(p.branch)} />
          ))}
          <div className="as-before col-[2/4] row-[2/4] flex flex-col justify-center gap-1.5 rounded-xl border border-gold/45 bg-[#0B1020] p-2.5 text-center">
            <span className={`text-gold ${lang === "zh" ? "text-xl tracking-[0.08em]" : "text-[15px] leading-snug lg:text-lg"}`}>{lang === "zh" ? "命" : N.palace("life")} · {lifeStars || "—"}</span>
            <span className="text-xs leading-snug text-haze">
              {t("app.chart.life_in", { branch: N.branch(chart.lifeBranch) })}
              <br />
              {t("app.chart.body_in", { branch: N.branch(chart.bodyBranch) })}
            </span>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-haze">{N.bureau(chart.bureau)}</span>
            <span className="text-[11.5px] leading-snug text-moon">{t("app.chart.year_hour", { year: N.stemBranch(chart.yearStem, chart.yearBranch), hour: N.branch(BRANCHES[chart.hour % 12]!) })}</span>
          </div>
        </div>
        {legend}
      </div>
      <section aria-live="polite" className="zw-words">
        {lead ? <div hidden={picked !== null}>{lead.body}</div> : null}
        {lead && picked === null ? null : (
          <div className="flex flex-col gap-2.5">
            {words}
            {lead ? <button type="button" onClick={() => setPick(null)} className="-ml-3 self-start word-tab underline">{lead.label}</button> : null}
          </div>
        )}
      </section>
      <div className="zw-rest">{patterns}</div>
    </div>
  );

  if (view === "simple") return simple();
  return (
    <Suspense fallback={<Detailing>{simple()}</Detailing>}>
      <DetailView chart={chart} now={now} owner={owner ?? null} lang={lang} pick={pick} onPick={setPick} marks={marks} lit={litSet} patterns={patterns} controls={controls} legend={legend} words={words} simple={simple} />
      {lead ? <div className="page-narrow">{lead.body}</div> : null}
    </Suspense>
  );
}
