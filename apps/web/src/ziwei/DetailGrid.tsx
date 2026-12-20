import { auxStarText, palaceText, ziweiLibrary, type ZiweiLibrary } from "@astro/meanings/ziwei";
import {
  BOSHI_ZH, BRANCH_ZH, BRANCHES, BRIGHTNESS_ZH, BUREAU_ZH, CHANGSHENG_ZH, isYangStem, JIANGQIAN_ZH, MINOR_ZH, PALACE_ZH, STAR_ZH, STEM_ZH, SUIQIAN_ZH,
  type AuxStar, type Branch, type ChartPalace, type MainStar, type StarPlacement, type ZiweiChart
} from "@astro/ziwei";
import { chartDetail, type ChartDetail, type PalaceDetail } from "@astro/ziwei/engine";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { useSession } from "../session";
import { MutagenChip, MutagenLegend, SPOT, type ChartNow, type ChartOwner, type Lang } from "./ChartGrid";
import { hourName } from "./compute";

/**
 * E1: the detailed chart (plan claude/zi-wei-detailed-chart-plan.md, board E1/E5). The engine recasts the saved chart
 * on this device for the minor stars, spirits, ages, lords and pillars; nothing here is sent or stored. Star names are
 * in Chinese on the grid, as on every classic chart; the palace in words carries the English.
 */

const KIND_TEXT = { helpful: "text-accent", difficult: "text-[#F2A37B]", other: "text-moon" } as const;

/** The ages, Chinese count, when a year's branch reaches this palace: first at the step from the birth year's branch. */
const yearAges = (chart: ZiweiChart, b: Branch, n: number) => {
  const first = ((BRANCHES.indexOf(b) - BRANCHES.indexOf(chart.yearBranch) + 12) % 12) + 1;
  return Array.from({ length: n }, (_, k) => first + 12 * k);
};

/** Where a palace meets the centre square, in a 400 × 400 box over the grid (each cell 100). */
const anchor = (b: Branch): [number, number] => {
  const [r, c] = SPOT[b];
  const clamp = (v: number) => Math.min(300, Math.max(100, v));
  return [clamp((c - 0.5) * 100), clamp((r - 0.5) * 100)];
};

function StarColumn({ s, main, lib }: { s: StarPlacement<string>; main: boolean; lib: ZiweiLibrary }) {
  const colour = main ? "font-semibold text-moon" : KIND_TEXT[auxStarText(lib, s.star as AuxStar).kind];
  return (
    <span className="flex flex-col items-center gap-px">
      <span lang="zh" className={`leading-[1.04] [text-orientation:upright] [writing-mode:vertical-rl] ${main ? "text-[13px] lg:text-[16px]" : "text-[11px] lg:text-[13px]"} ${colour}`}>{STAR_ZH[s.star as MainStar]}</span>
      <span className="min-h-[8.5px] text-[8.5px] leading-none text-muted lg:min-h-[10px] lg:text-[10px]">{s.brightness ? BRIGHTNESS_ZH[s.brightness] : ""}</span>
      {s.mutagen ? <MutagenChip m={s.mutagen} /> : null}
    </span>
  );
}

function DetailCell({ chart, p, d, lib, selected, related, marks, onPick }: { chart: ZiweiChart; p: ChartPalace; d: PalaceDetail; lib: ZiweiLibrary; selected: boolean; related: boolean; marks: string[]; onPick: () => void }) {
  const { t } = useSession();
  const [r, c] = SPOT[p.branch];
  const life = p.branch === chart.lifeBranch;
  const frame = selected ? "border-[1.5px] border-accent bg-[#111A2E]" : life ? "border border-gold/75 bg-[#0B1020]" : related ? "border border-[#3A4E7A] bg-[#0E1630]" : "border border-nebula bg-[#0B1020]";
  const tag = "rounded-[3px] px-[3px] py-px text-[8.5px] leading-none lg:text-[10px]";
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t("app.chart.palace_aria", { palace: palaceText(lib, p.palace).name })}
      onClick={onPick}
      style={{ gridRow: r, gridColumn: c }}
      className={`flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-[9px] p-1 text-left text-moon lg:p-1.5 ${frame}`}
    >
      <span className="flex min-h-0 flex-1 items-start gap-px overflow-hidden lg:gap-1">
        {p.main.map((s) => <StarColumn key={s.star} s={s} main lib={lib} />)}
        {p.aux.map((s) => <StarColumn key={s.star} s={s} main={false} lib={lib} />)}
      </span>
      <span lang="zh" className="flex max-h-[2.6em] flex-wrap gap-x-1 overflow-hidden text-[9px] leading-[1.3] text-haze lg:text-[11px]">
        {d.minor.map((m) => <span key={m}>{MINOR_ZH[m]}</span>)}
      </span>
      <span lang="zh" className="flex justify-between gap-0.5 whitespace-nowrap text-[8.5px] text-haze lg:text-[10px]">
        <span>{CHANGSHENG_ZH[d.spirits.changsheng]} {BOSHI_ZH[d.spirits.boshi]}</span>
        <span>{p.decade[0]}–{p.decade[1]}</span>
      </span>
      <span lang="zh" className="hidden justify-between gap-0.5 whitespace-nowrap text-[10px] text-haze lg:flex">
        <span>{JIANGQIAN_ZH[d.spirits.jiangqian]} {SUIQIAN_ZH[d.spirits.suiqian]}</span>
        <span>小限 {d.smallLimit.slice(0, 4).join(" ")}</span>
      </span>
      <span lang="zh" className="hidden justify-end whitespace-nowrap text-[10px] text-haze lg:flex">流年 {yearAges(chart, p.branch, 4).join(" ")}</span>
      <span className="flex min-h-3 flex-wrap gap-0.5 lg:min-h-4">
        {p.body ? <span lang="zh" className={`${tag} border border-gold text-gold`}>身</span> : null}
        {marks.map((m) => <span key={m} className={`${tag} bg-accent font-mono uppercase text-night`}>{m}</span>)}
      </span>
      <span className="flex items-baseline justify-between gap-0.5 whitespace-nowrap">
        <span lang="zh" className={`text-[11.5px] lg:text-[13px] ${life ? "text-gold" : "text-moon"}`}>
          {PALACE_ZH[p.palace]}
          <span className="hidden font-mono text-[9px] uppercase tracking-[0.06em] text-haze lg:inline"> {palaceText(ziweiLibrary("en"), p.palace).name}</span>
        </span>
        <span lang="zh" className="text-[11px] lg:text-[13px]">{STEM_ZH[p.stem]}{BRANCH_ZH[p.branch]}</span>
      </span>
    </button>
  );
}

function Centre({ chart, d, lib, lang, now, owner }: { chart: ZiweiChart; d: ChartDetail; lib: ZiweiLibrary; lang: Lang; now: ChartNow | null; owner: ChartOwner | null }) {
  const { t } = useSession();
  const life = chart.palaces[BRANCHES.indexOf(chart.lifeBranch)]!;
  const polarity = `${isYangStem(chart.yearStem) ? "yang" : "yin"}_${chart.calcAs}` as const;
  const hour = hourName(chart.hour).split(" ")[0]!;
  const lunar = t(chart.lunar.leap ? "app.chart.lunar_date_leap" : "app.chart.lunar_date", { month: String(chart.lunar.month), day: String(chart.lunar.day), hour });
  const age = now?.lunar ? now.lunar.year - chart.lunar.year + 1 : null;
  const pillarNames = ["app.chart.pillar_year", "app.chart.pillar_month", "app.chart.pillar_day", "app.chart.pillar_hour"] as const;
  return (
    <div className="col-[2/4] row-[2/4] flex flex-col items-center justify-center gap-1 rounded-xl border border-gold/45 bg-[#0B1020] p-2 text-center lg:gap-1.5 lg:p-4">
      {owner ? <span className="text-[11px] text-moon lg:text-[13px]">{[owner.firstName, lib.labels.polarity[polarity]].filter(Boolean).join(" · ")}</span> : null}
      <span lang="zh" className="text-lg tracking-[0.08em] text-gold lg:text-2xl">命 · {life.main.map((s) => STAR_ZH[s.star]).join(" ") || "—"}</span>
      <span className="font-mono text-[9px] uppercase tracking-[0.06em] text-haze lg:text-[10.5px]">{lib.labels.bureau[chart.bureau]}{lang === "en" ? ` · ${BUREAU_ZH[chart.bureau]}` : ""}</span>
      <span className="text-[11.5px] lg:text-sm">{t("app.chart.lords", { life: STAR_ZH[d.lifeLord], body: STAR_ZH[d.bodyLord] })}</span>
      <dl aria-label={t("app.chart.pillars")} className="m-0 grid grid-cols-4 gap-2.5 lg:gap-4">
        {d.pillars.map((x, i) => (
          <div key={pillarNames[i]} className="flex flex-col-reverse items-center gap-0.5">
            <dd lang="zh" className="m-0 text-sm leading-tight lg:text-lg">{STEM_ZH[x.stem]}<br />{BRANCH_ZH[x.branch]}</dd>
            <dt className="text-[9.5px] text-muted lg:text-[11px]">{t(pillarNames[i]!)}</dt>
          </div>
        ))}
      </dl>
      <span className="text-[10.5px] leading-snug text-haze lg:text-[12.5px]">
        {lunar}
        {age ? <><br />{t("app.chart.age", { age: String(age) })}</> : null}
        {owner && owner.sunTime !== null ? <><br />{t(owner.sunTime ? "app.chart.sun_used" : "app.chart.sun_chosen")}</> : null}
      </span>
    </div>
  );
}

/** The trines of the picked palace (三方四正): a triangle to its two trines and a dashed line to the palace opposite. */
function Trines({ pick }: { pick: Branch }) {
  const i = BRANCHES.indexOf(pick);
  const trio = [i, i + 4, i + 8].map((n) => BRANCHES[n % 12]!);
  const [x1, y1] = anchor(pick);
  const [x2, y2] = anchor(BRANCHES[(i + 6) % 12]!);
  return (
    <svg aria-hidden="true" viewBox="0 0 400 400" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
      <polygon points={trio.map((b) => anchor(b).join(",")).join(" ")} fill="rgb(140 178 255 / 0.05)" stroke="#8CB2FF" strokeOpacity="0.7" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8CB2FF" strokeOpacity="0.7" strokeWidth="1.2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Directions round the square, on wide screens (the palace in words has them on every screen). */
function Compass({ lib }: { lib: ZiweiLibrary }) {
  const place = (b: Branch): CSSProperties => {
    const [r, c] = SPOT[b];
    const along = (n: number) => `${(n - 0.5) * 25}%`;
    if (r === 1) return { top: -16, left: along(c), transform: "translateX(-50%)" };
    if (r === 4) return { bottom: -16, left: along(c), transform: "translateX(-50%)" };
    return { [c === 1 ? "left" : "right"]: -16, top: along(r), transform: "translateY(-50%)", writingMode: "vertical-rl" };
  };
  return (
    <>
      {BRANCHES.map((b) => (
        <span key={b} aria-hidden="true" style={place(b)} className="absolute hidden whitespace-nowrap text-[10px] text-muted lg:block">{lib.labels.direction[b]}</span>
      ))}
    </>
  );
}

function DetailWords({ chart, p, d, lib }: { chart: ZiweiChart; p: ChartPalace; d: PalaceDetail; lib: ZiweiLibrary }) {
  const { t } = useSession();
  const i = BRANCHES.indexOf(p.branch);
  const name = (b: Branch) => palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name;
  const h3 = "m-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-haze";
  return (
    <div className="flex flex-col gap-2.5 border-t border-nebula pt-3">
      {p.aux.length ? (
        <div className="flex flex-col gap-1">
          <h3 className={h3}>{t("app.chart.d_aux")}</h3>
          {p.aux.map((s) => (
            <p key={s.star} className="m-0 text-[13px] leading-relaxed text-haze">
              <span lang="zh" className={KIND_TEXT[auxStarText(lib, s.star).kind]}>{STAR_ZH[s.star]}</span>
              {s.brightness ? ` (${lib.labels.brightness[s.brightness]})` : ""} {auxStarText(lib, s.star).name}
            </p>
          ))}
        </div>
      ) : null}
      {d.minor.length ? (
        <div className="flex flex-col gap-1">
          <h3 className={h3}>{t("app.chart.d_minor")}</h3>
          <p lang="zh" className="m-0 text-[13px] leading-relaxed text-moon">{d.minor.map((m) => MINOR_ZH[m]).join("、")}</p>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <h3 className={h3}>{t("app.chart.d_spirits")}</h3>
        <p lang="zh" className="m-0 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[13px] text-moon">
          <span><span className="text-muted">长生</span> {CHANGSHENG_ZH[d.spirits.changsheng]}</span>
          <span><span className="text-muted">博士</span> {BOSHI_ZH[d.spirits.boshi]}</span>
          <span><span className="text-muted">将前</span> {JIANGQIAN_ZH[d.spirits.jiangqian]}</span>
          <span><span className="text-muted">岁前</span> {SUIQIAN_ZH[d.spirits.suiqian]}</span>
        </p>
      </div>
      <p className="m-0 text-[13px] leading-relaxed text-haze">
        {t("app.chart.d_decade", { from: String(p.decade[0]), to: String(p.decade[1]), start: String(chart.lunar.year + p.decade[0] - 1), end: String(chart.lunar.year + p.decade[1] - 1) })}
        <br />
        {t("app.chart.d_small", { ages: d.smallLimit.slice(0, 6).join(", ") })}
        <br />
        {t("app.chart.d_year_ages", { ages: yearAges(chart, p.branch, 6).join(", ") })}
        <br />
        {t("app.chart.d_direction", { direction: lib.labels.direction[p.branch] })}
      </p>
      <p className="m-0 text-[13px] leading-relaxed text-moon">
        {t("app.chart.d_trines", { a: name(BRANCHES[(i + 4) % 12]!), b: name(BRANCHES[(i + 8) % 12]!), c: name(BRANCHES[(i + 6) % 12]!) })}
      </p>
    </div>
  );
}

export default function DetailView(props: {
  chart: ZiweiChart;
  now: ChartNow | null;
  owner: ChartOwner | null;
  lang: Lang;
  pick: Branch;
  onPick: (b: Branch) => void;
  marks: Partial<Record<Branch, string[]>>;
  controls: ReactNode;
  words: ReactNode;
  simple: (note?: ReactNode) => ReactNode;
}) {
  const { chart, now, owner, lang, pick, onPick, marks, controls, words, simple } = props;
  const { t } = useSession();
  const d = useMemo(() => chartDetail(chart), [chart]);
  if (!d) return <>{simple(<p role="status" className="m-0 rounded-xl bg-accent/8 px-3 py-2 text-[13px] text-moon">{t("app.chart.detail_off")}</p>)}</>;
  const lib = ziweiLibrary(lang);
  const i = BRANCHES.indexOf(pick);
  const related = new Set([i + 4, i + 6, i + 8].map((n) => BRANCHES[n % 12]!));
  const sel = chart.palaces[i]!;
  return (
    <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] xl:items-start xl:gap-8">
      <div className="flex max-w-[792px] flex-col gap-3">
        {controls}
        <div className="relative lg:m-4">
          <Compass lib={lib} />
          <div className="grid grid-cols-4 grid-rows-[repeat(4,168px)] gap-[3px] lg:grid-rows-[repeat(4,196px)] lg:gap-[5px]">
            {chart.palaces.map((p, n) => (
              <DetailCell key={p.branch} chart={chart} p={p} d={d.palaces[n]!} lib={lib} selected={p.branch === pick} related={related.has(p.branch)} marks={marks[p.branch] ?? []} onPick={() => onPick(p.branch)} />
            ))}
            <Centre chart={chart} d={d} lib={lib} lang={lang} now={now} owner={owner} />
          </div>
          <Trines pick={pick} />
        </div>
        <MutagenLegend lib={lib} />
      </div>
      <section aria-live="polite" className="flex max-w-[792px] flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4 lg:p-5 xl:sticky xl:top-10">
        {words}
        <DetailWords chart={chart} p={sel} d={d.palaces[i]!} lib={lib} />
      </section>
    </div>
  );
}
