import { auxStarText, palaceText, ziweiLibrary, zwNames, type ZiweiLibrary, type ZiweiNames } from "@astro/meanings/ziwei";
import {
  tenGod, BRANCHES, flyFrom, laiyin, selfMutagens, starBranch, STEM_MUTAGENS, isYangStem, MUTAGENS, PALACES, STEMS,
  type AuxStar, type Branch, type ChartPalace, type Mutagen, type Palace, type Star, type StarPlacement, type ZiweiChart
} from "@astro/ziwei";
import { chartDetail, chartLayers, luckPeriods, type ChartDetail, type ChartLayer, type LuckPeriods, type PalaceDetail } from "@astro/ziwei/engine";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useSession } from "../session";
import { MutagenChip, MutagenLegend, SPOT, type ChartNow, type ChartOwner, type Lang } from "./ChartGrid";

/**
 * E1: the detailed chart (plan claude/zi-wei-detailed-chart-plan.md, board E1/E5). The engine recasts the saved chart
 * on this device for the minor stars, spirits, ages, lords and pillars; nothing here is sent or stored. In 中文 the grid
 * reads as a classic chart (names written top to bottom); in English every name is English (owner, 23 Dec), one star a
 * line, and the palace in words adds the pinyin.
 */

const KIND_TEXT = { helpful: "text-accent", difficult: "text-[#F2A37B]", other: "text-moon" } as const;

/** E2: the decade (大, teal) and year (流, rose) laid over the birth chart. */
type Layers = { decade: ChartLayer | null; year: ChartLayer | null };
const TEAL = "#6FD6C2";
const ROSE = "#F2A0C6";
const SHORT: Record<Palace, string> = { life: "命", siblings: "兄", partner: "夫", children: "子", wealth: "财", health: "疾", travel: "迁", friends: "友", career: "官", home: "田", inner: "福", parents: "父" };
/** The palace a layer calls this branch: its own Life palace, then backwards round the branches like the birth chart. */
const layerPalace = (l: ChartLayer, b: Branch): Palace => PALACES[(BRANCHES.indexOf(l.branch) - BRANCHES.indexOf(b) + 12) % 12]!;
const layerMutagen = (l: ChartLayer | null, star: Star): Mutagen | null => (l ? (MUTAGENS.find((m) => l.mutagens[m] === star) ?? null) : null);
/** Which decade (by its palace) and year (lunar) are laid over the chart; both null shows the birth chart alone. */
type When = { decade: Branch | null; year: number | null };
const H3 = "m-0 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-haze";
const layerChip = (colour: string, m: Mutagen): CSSProperties => ({ color: colour, border: `1px ${m === "ji" ? "dashed" : "solid"} ${colour}` });

/** The ages, Chinese count, when a year's branch reaches this palace: first at the step from the birth year's branch. */
const yearAges = (chart: ZiweiChart, b: Branch, n: number) => {
  const first = ((BRANCHES.indexOf(b) - BRANCHES.indexOf(chart.yearBranch) + 12) % 12) + 1;
  return Array.from({ length: n }, (_, k) => first + 12 * k);
};

/** Where a palace meets the centre square, in pixels of a w × h grid (the centre is the middle half each way). */
const anchor = (b: Branch, w: number, h: number): [number, number] => {
  const [r, c] = SPOT[b];
  const clamp = (v: number) => Math.min(0.75, Math.max(0.25, v));
  return [clamp((c - 0.5) / 4) * w, clamp((r - 0.5) / 4) * h];
};

/** E3: how the picked palace is read: its trines (三合), the birth year's transformations (四化) or its own stem's (飞星). */
type Lens = "trines" | "four" | "flying";
const LENSES = ["trines", "four", "flying"] as const;
const ARROW: Record<Mutagen, string> = { lu: "#8CB2FF", quan: "#E6ECF5", ke: "#A9B4C8", ji: "#E9B44C" };

/** The grid's size, so lines and arrowheads are drawn in real pixels and never stretch. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e && setSize([e.contentRect.width, e.contentRect.height]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, size };
}

function StarColumn({ s, main, lib, N, layers, fly }: { s: StarPlacement<string>; main: boolean; lib: ZiweiLibrary; N: ZiweiNames; layers: Layers; fly?: Mutagen }) {
  const colour = main ? "font-semibold text-moon" : KIND_TEXT[auxStarText(lib, s.star as AuxStar).kind];
  const dm = layerMutagen(layers.decade, s.star as Star);
  const ym = layerMutagen(layers.year, s.star as Star);
  const chip = "whitespace-nowrap rounded-[3px] px-[2px] py-px text-[8.5px] leading-none lg:text-[10px]";
  const chips = (
    <>
      {s.mutagen ? <MutagenChip m={s.mutagen} lang={N.lang} /> : null}
      {dm ? <span className={chip} style={layerChip(TEAL, dm)}>{N.tags.decade}{N.mutagenMark(dm)}</span> : null}
      {ym ? <span className={chip} style={layerChip(ROSE, ym)}>{N.tags.year}{N.mutagenMark(ym)}</span> : null}
      {fly ? <span className={`${chip} text-night`} style={{ background: ARROW[fly] }}>{N.tags.fly}{N.mutagenMark(fly)}</span> : null}
    </>
  );
  // English: one star a line (name, brightness, chips). 中文: written top to bottom, as on a classic chart.
  if (N.lang === "en") {
    return (
      <span className="flex flex-wrap items-baseline gap-x-0.5 gap-y-px">
        <span className={`leading-tight ${main ? "text-[10.5px] lg:text-[13px]" : "text-[9.5px] lg:text-[11.5px]"} ${colour}`}>{N.star(s.star as Star)}</span>
        {s.brightness ? <span className="text-[8px] leading-none text-muted lg:text-[9.5px]">{N.brightness(s.brightness)}</span> : null}
        {chips}
      </span>
    );
  }
  return (
    <span className="flex flex-col items-center gap-px">
      <span lang="zh" className={`leading-[1.04] [text-orientation:upright] [writing-mode:vertical-rl] ${main ? "text-[13px] lg:text-[16px]" : "text-[11px] lg:text-[13px]"} ${colour}`}>{N.star(s.star as Star)}</span>
      <span className="min-h-[8.5px] text-[8.5px] leading-none text-muted lg:min-h-[10px] lg:text-[10px]">{s.brightness ? N.brightness(s.brightness) : ""}</span>
      {chips}
    </span>
  );
}

/** What a lens adds to one palace: tags (来因, 自化) and 飞 chips on the stars the picked palace flies to. */
interface LensMarks {
  tags: { text: string; style: CSSProperties }[];
  fly: Partial<Record<Star, Mutagen>>;
}

function DetailCell({ chart, p, d, lib, N, layers, lens, selected, related, lit, marks, onPick }: { chart: ZiweiChart; p: ChartPalace; d: PalaceDetail; lib: ZiweiLibrary; N: ZiweiNames; layers: Layers; lens: LensMarks; selected: boolean; related: boolean; lit: boolean; marks: string[]; onPick: () => void }) {
  const n = BRANCHES.indexOf(p.branch);
  const { t } = useSession();
  const [r, c] = SPOT[p.branch];
  const life = p.branch === chart.lifeBranch;
  const frame = selected ? "border-[1.5px] border-accent bg-[#1A1F32]" : life ? "border border-gold/75 bg-[#0B1020]" : related ? "border border-[#3A4E7A] bg-[#0E1630]" : "border border-nebula bg-[#0B1020]";
  const tag = "rounded-[3px] px-[3px] py-px text-[8.5px] leading-none lg:text-[10px]";
  const glow = lit ? " shadow-[0_0_0_2px_var(--color-ok)]" : "";
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t("app.chart.palace_aria", { palace: palaceText(lib, p.palace).name })}
      onClick={onPick}
      style={{ gridRow: r, gridColumn: c }}
      className={`flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-[9px] p-1 text-left text-moon lg:p-1.5 ${frame}${glow}`}
    >
      <span className={`flex min-h-0 flex-1 overflow-hidden ${N.lang === "en" ? "flex-col gap-px" : "items-start gap-px lg:gap-1"}`}>
        {p.main.map((s) => <StarColumn key={s.star} s={s} main lib={lib} N={N} layers={layers} fly={lens.fly[s.star]} />)}
        {p.aux.map((s) => <StarColumn key={s.star} s={s} main={false} lib={lib} N={N} layers={layers} fly={lens.fly[s.star]} />)}
      </span>
      <span lang={N.lang} className={`flex flex-wrap gap-x-1 overflow-hidden text-haze ${N.lang === "en" ? "max-h-[2.5em] text-[8px] leading-[1.25] lg:text-[10px]" : "max-h-[2.6em] text-[9px] leading-[1.3] lg:text-[11px]"}`}>
        {layers.decade?.moving[n]!.map((m) => <span key={`d${m}`} style={{ color: TEAL }}>{N.tags.movingDecade}{N.moving(m)}</span>)}
        {layers.year?.moving[n]!.map((m) => <span key={`y${m}`} style={{ color: ROSE }}>{N.tags.movingYear}{N.moving(m)}</span>)}
        {d.minor.map((m) => <span key={m}>{N.star(m)}</span>)}
      </span>
      <span lang={N.lang} className="flex justify-between gap-0.5 whitespace-nowrap text-[8.5px] text-haze lg:text-[10px]">
        <span className="truncate">{N.changsheng(d.spirits.changsheng)} {N.boshi(d.spirits.boshi)}</span>
        <span>{p.decade[0]}–{p.decade[1]}</span>
      </span>
      <span lang={N.lang} className="hidden justify-between gap-0.5 whitespace-nowrap text-[10px] text-haze lg:flex">
        <span className="truncate">{N.jiangqian(d.spirits.jiangqian)} {N.suiqian(d.spirits.suiqian)}</span>
        <span>{N.tags.limit} {d.smallLimit.slice(0, 4).join(" ")}</span>
      </span>
      <span lang={N.lang} className="hidden justify-end whitespace-nowrap text-[10px] text-haze lg:flex">{N.tags.years} {yearAges(chart, p.branch, 4).join(" ")}</span>
      <span className="flex min-h-3 flex-wrap gap-0.5 lg:min-h-4">
        {p.body ? <span lang={N.lang} className={`${tag} border border-gold text-gold`}>{N.tags.body}</span> : null}
        {lens.tags.map((x) => <span key={x.text} lang={N.lang} className={tag} style={x.style}>{x.text}</span>)}
        {layers.decade ? <span lang={N.lang} className={`${tag} text-night`} style={{ background: TEAL }}>{N.tags.decade}{N.lang === "zh" ? SHORT[layerPalace(layers.decade, p.branch)] : ` ${N.palace(layerPalace(layers.decade, p.branch))}`}</span> : null}
        {layers.year ? <span lang={N.lang} className={`${tag} text-night`} style={{ background: ROSE }}>{N.tags.year}{N.lang === "zh" ? SHORT[layerPalace(layers.year, p.branch)] : ` ${N.palace(layerPalace(layers.year, p.branch))}`}</span> : null}
        {marks.map((m) => <span key={m} className={`${tag} bg-accent font-mono uppercase text-night`}>{m}</span>)}
      </span>
      <span className="flex items-baseline justify-between gap-0.5 whitespace-nowrap">
        <span lang={N.lang} className={`text-[11.5px] lg:text-[13px] ${life ? "text-gold" : "text-moon"} ${N.lang === "en" ? "flex-none" : "truncate"}`}>
          {N.palace(p.palace)}
          {N.lang === "zh" ? <span className="hidden font-mono text-[9px] uppercase tracking-[0.06em] text-haze lg:inline"> {palaceText(ziweiLibrary("en"), p.palace).name}</span> : null}
        </span>
        {N.lang === "zh" ? (
          <span lang="zh" className="text-[11px] lg:text-[13px]">{N.stemBranch(p.stem, p.branch)}</span>
        ) : (
          // English on a phone: the animal alone, so the palace name stays whole; "Earth Snake" from desktop up.
          <span className="min-w-0 truncate text-[8.5px] text-haze lg:text-[10.5px]">
            <span className="lg:hidden">{N.branch(p.branch)}</span>
            <span className="hidden lg:inline">{N.stemBranch(p.stem, p.branch)}</span>
          </span>
        )}
      </span>
    </button>
  );
}

function Centre({ chart, d, lib, N, now, owner }: { chart: ZiweiChart; d: ChartDetail; lib: ZiweiLibrary; N: ZiweiNames; now: ChartNow | null; owner: ChartOwner | null }) {
  const { t } = useSession();
  const life = chart.palaces[BRANCHES.indexOf(chart.lifeBranch)]!;
  const polarity = `${isYangStem(chart.yearStem) ? "yang" : "yin"}_${chart.calcAs}` as const;
  const hour = N.branch(BRANCHES[chart.hour % 12]!);
  const lunar = t(chart.lunar.leap ? "app.chart.lunar_date_leap" : "app.chart.lunar_date", { month: String(chart.lunar.month), day: String(chart.lunar.day), hour });
  const age = now?.lunar ? now.lunar.year - chart.lunar.year + 1 : null;
  const pillarNames = ["app.chart.pillar_year", "app.chart.pillar_month", "app.chart.pillar_day", "app.chart.pillar_hour"] as const;
  return (
    <div className="as-before col-[2/4] row-[2/4] flex flex-col items-center justify-center gap-1 rounded-xl border border-gold/45 bg-[#0B1020] p-2 text-center lg:gap-1.5 lg:p-4">
      {owner ? <span className="text-[11px] text-moon lg:text-[13px]">{[owner.firstName, lib.labels.polarity[polarity]].filter(Boolean).join(" · ")}</span> : null}
      <span lang={N.lang} className={`text-gold ${N.lang === "zh" ? "text-lg tracking-[0.08em] lg:text-2xl" : "text-[14px] leading-snug lg:text-xl"}`}>{N.lang === "zh" ? "命" : N.palace("life")} · {life.main.map((s) => N.star(s.star)).join(N.lang === "zh" ? " " : " · ") || "—"}</span>
      <span className="font-mono text-[9px] uppercase tracking-[0.06em] text-haze lg:text-[10.5px]">{N.bureau(chart.bureau)}</span>
      <span className="text-[11.5px] lg:text-sm">{t("app.chart.lords", { life: N.star(d.lifeLord), body: N.star(d.bodyLord) })}</span>
      <dl aria-label={t("app.chart.pillars")} className="m-0 grid grid-cols-4 gap-2.5 lg:gap-4">
        {d.pillars.map((x, i) => (
          <div key={pillarNames[i]} className="flex flex-col-reverse items-center gap-0.5">
            <dd lang={N.lang} className={`m-0 leading-tight ${N.lang === "zh" ? "text-sm lg:text-lg" : "text-[10.5px] lg:text-[14px]"}`}>
              <span className="block text-[9px] text-haze lg:text-[10.5px]">{i === 2 ? t("app.chart.day_master") : N.tenGod(tenGod(d.pillars[2]!.stem, x.stem))}</span>
              {N.stemShort(x.stem)}<br />{N.branch(x.branch)}
            </dd>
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

/**
 * Lines over the centre: the trines (三方四正) as a triangle and a dashed line opposite, or a lens's four arrows
 * (禄 权 科 忌), each nudged sideways so arrows to the same palace stay apart.
 */
function Overlay({ pick, lens, arrows, size }: { pick: Branch; lens: Lens; arrows: { from: Branch; to: Branch; m: Mutagen }[]; size: [number, number] }) {
  const id = useId().replace(/:/g, "");
  const [w, h] = size;
  if (!w || !h) return null;
  const at = (b: Branch) => anchor(b, w, h);
  const line = { strokeWidth: 1.3, strokeOpacity: 0.75 };
  if (lens === "trines") {
    const i = BRANCHES.indexOf(pick);
    const [x1, y1] = at(pick);
    const [x2, y2] = at(BRANCHES[(i + 6) % 12]!);
    return (
      <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} className="pointer-events-none absolute inset-0 size-full">
        <polygon points={[i, i + 4, i + 8].map((n) => at(BRANCHES[n % 12]!).join(",")).join(" ")} fill="rgb(140 178 255 / 0.05)" stroke="#8CB2FF" {...line} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8CB2FF" strokeDasharray="4 4" {...line} />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} className="pointer-events-none absolute inset-0 size-full">
      <defs>
        {MUTAGENS.map((m) => (
          <marker key={m} id={`${id}${m}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill={ARROW[m]} />
          </marker>
        ))}
      </defs>
      {arrows.map(({ from, to, m }, k) => {
        const [a1, b1] = at(from);
        const [a2, b2] = at(to);
        const dx = a2 - a1;
        const dy = b2 - b1;
        const len = Math.hypot(dx, dy) || 1;
        const off = (k - 1.5) * 3;
        const [nx, ny] = [(-dy / len) * off, (dx / len) * off];
        return <line key={m} x1={a1 + nx} y1={b1 + ny} x2={a2 + nx - (dx / len) * 3} y2={b2 + ny - (dy / len) * 3} stroke={ARROW[m]} strokeDasharray={m === "ji" ? "5 3" : undefined} markerEnd={`url(#${id}${m})`} {...line} />;
      })}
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

/** E2: ten-year periods, then the years of the chosen one. Tapping one lays it over the chart and picks its Life palace. */
function Timeline({ chart, now, when, onWhen, N }: { chart: ZiweiChart; now: ChartNow | null; when: When; onWhen: (w: When, pick: Branch | null) => void; N: ZiweiNames }) {
  const { t } = useSession();
  const decades = [...chart.palaces].sort((a, b) => a.decade[0] - b.decade[0]);
  const chosen = when.decade ? chart.palaces[BRANCHES.indexOf(when.decade)]! : null;
  const startOf = (age: number) => chart.lunar.year + age - 1;
  const chip = "flex min-h-12 flex-none flex-col items-start gap-0.5 rounded-xl px-2.5 py-1.5 text-left text-moon";
  const look = (on: boolean, colour: string): CSSProperties => (on ? { border: `1.5px solid ${colour}`, background: "#1A1F32" } : { border: "1px solid var(--color-nebula)", background: "#0B1020" });
  const sub = "whitespace-nowrap text-[10.5px] text-haze";
  return (
    <div className="flex flex-col gap-2">
      <h3 className={H3}>{t("app.chart.tl_decades")}</h3>
      <div role="group" aria-label={t("app.chart.tl_decades")} className="flex gap-1.5 overflow-x-auto pb-1">
        <button type="button" aria-pressed={!when.decade} onClick={() => onWhen({ decade: null, year: null }, null)} className={chip} style={look(!when.decade, "#8CB2FF")}>
          <span className="text-[13px] font-semibold">{t("app.chart.tl_birth")}</span>
          <span className={sub}>{t("app.chart.tl_birth_sub")}</span>
        </button>
        {decades.map((p) => (
          <button key={p.branch} type="button" aria-pressed={when.decade === p.branch} onClick={() => onWhen({ decade: p.branch, year: null }, p.branch)} className={chip} style={look(when.decade === p.branch, TEAL)}>
            <span className="whitespace-nowrap text-[13px] font-semibold">
              {p.decade[0]}–{p.decade[1]} {now?.decade.branch === p.branch ? <span className="text-[9.5px] font-normal" style={{ color: TEAL }}>{t("app.chart.tl_now")}</span> : null}
            </span>
            <span className={sub}>{N.stemBranch(p.stem, p.branch)} · {startOf(p.decade[0])}</span>
          </button>
        ))}
      </div>
      {chosen ? (
        <>
          <h3 className={H3}>{t("app.chart.tl_years", { from: String(chosen.decade[0]), to: String(chosen.decade[1]) })}</h3>
          <div role="group" aria-label={t("app.chart.tl_years", { from: String(chosen.decade[0]), to: String(chosen.decade[1]) })} className="flex gap-1.5 overflow-x-auto pb-1">
            {Array.from({ length: 10 }, (_, k) => startOf(chosen.decade[0]) + k).map((y) => {
              const on = when.year === y;
              const branch = BRANCHES[(y - 4) % 12]!;
              return (
                <button key={y} type="button" aria-pressed={on} onClick={() => onWhen({ decade: chosen.branch, year: on ? null : y }, on ? chosen.branch : branch)} className={chip} style={look(on, ROSE)}>
                  <span className="whitespace-nowrap text-[13px] font-semibold">
                    {y} {now?.lunar?.year === y ? <span className="text-[9.5px] font-normal" style={{ color: ROSE }}>{t("app.chart.tl_now")}</span> : null}
                  </span>
                  <span className={sub}>{N.stemBranch(STEMS[(y - 4) % 10]!, branch)} · {t("app.chart.tl_age", { age: String(y - chart.lunar.year + 1) })}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** E4: 八字 大运, the eight ten-year luck pillars with their 十神 (against the day stem), the current one outlined. */
function Luck({ luck, day, nowYear, lib, N }: { luck: LuckPeriods; day: ChartDetail["pillars"][number]; nowYear: number | null; lib: ZiweiLibrary; N: ZiweiNames }) {
  const { t } = useSession();
  const current = luck.pillars.find((p) => nowYear !== null && nowYear >= p.year && nowYear < p.year + 10);
  const currentGod = current ? tenGod(day.stem, current.stem) : null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className={H3}>{t("app.chart.luck_title")}</h3>
      <ol className="m-0 grid list-none grid-cols-8 gap-1 p-0">
        {luck.pillars.map((p) => {
          const on = nowYear !== null && nowYear >= p.year && nowYear < p.year + 10;
          return (
            <li key={p.year} aria-current={on ? "true" : undefined} className={`flex flex-col items-center gap-px rounded-[10px] py-1.5 ${on ? "border-[1.5px] border-accent bg-[#1A1F32]" : "border border-nebula"}`}>
              <span lang={N.lang} className="text-[9px] text-haze lg:text-[10.5px]">{N.tenGod(tenGod(day.stem, p.stem))}</span>
              <span lang={N.lang} className={`leading-tight ${N.lang === "zh" ? "text-[15px] lg:text-lg" : "text-[10px] lg:text-[13px]"}`}>{N.stemShort(p.stem)}<br />{N.branch(p.branch)}</span>
              <span className="text-[9.5px] text-haze lg:text-[11px]">{t("app.chart.tl_age", { age: String(p.age) })}</span>
              <span className="text-[9.5px] text-muted lg:text-[11px]">{p.year}</span>
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-[12px] leading-relaxed text-haze">
        {t("app.chart.luck_start", { years: String(luck.after.years), months: String(luck.after.months), year: String(luck.pillars[0]!.year), direction: t(luck.forward ? "app.chart.luck_forward" : "app.chart.luck_backward") })}{" "}
        {t("app.chart.luck_note", { day: N.stem(day.stem) })}
      </p>
      {currentGod ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          {t("app.chart.luck_now", { pillar: N.stemBranch(current!.stem, current!.branch), gloss: lib.glosses.tenGod[currentGod] })}
        </p>
      ) : null}
    </div>
  );
}

function LayerKey({ layers, N }: { layers: Layers; N: ZiweiNames }) {
  const { t } = useSession();
  if (!layers.decade && !layers.year) return null;
  const tag = "mr-1 rounded-[3px] px-[3px] py-px text-[10px]";
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-haze">
      {layers.decade ? <span><span lang={N.lang} className={tag} style={layerChip(TEAL, "lu")}>{N.tags.decade}</span>{t("app.chart.key_decade")}</span> : null}
      {layers.year ? <span><span lang={N.lang} className={tag} style={layerChip(ROSE, "lu")}>{N.tags.year}</span>{t("app.chart.key_year")}</span> : null}
    </div>
  );
}

/** A spirit's gloss is "Name: meaning" (English) or "名：释义" (中文); the name is already shown, so keep the meaning. */
const spiritGloss = (g: string) => (g.includes("：") ? g.slice(g.indexOf("：") + 1) : g.includes(": ") ? g.slice(g.indexOf(": ") + 2) : g);

const giving = (l: ChartLayer, N: ZiweiNames) => MUTAGENS.map((m) => `${N.lang === "zh" ? N.mutagenMark(m) : `${N.mutagen(m)}:`} ${N.star(l.mutagens[m])}`).join(" · ");

function DetailWords({ chart, p, d, lib, N, layers, when, lens }: { chart: ZiweiChart; p: ChartPalace; d: PalaceDetail; lib: ZiweiLibrary; N: ZiweiNames; layers: Layers; when: When; lens: Lens }) {
  const { t } = useSession();
  const i = BRANCHES.indexOf(p.branch);
  const moving = [...(layers.decade?.moving[i]!.map((m) => `${N.tags.movingDecade}${N.moving(m)}`) ?? []), ...(layers.year?.moving[i]!.map((m) => `${N.tags.movingYear}${N.moving(m)}`) ?? [])];
  const dp = layers.decade ? chart.palaces[BRANCHES.indexOf(layers.decade.branch)]!.decade : null;
  const sends = (m: Mutagen, star: Star) => `${N.lang === "zh" ? N.mutagenMark(m) : N.mutagen(m)} → ${N.star(star)} (${name(starBranch(chart, star))})`;
  const name = (b: Branch) => palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name;
  const h3 = H3;
  return (
    <div className="flex flex-col gap-2.5 border-t border-nebula pt-3">
      {p.aux.length ? (
        <div className="flex flex-col gap-1">
          <h3 className={h3}>{t("app.chart.d_aux")}</h3>
          {p.aux.map((s) => (
            <p key={s.star} className="m-0 text-[13px] leading-relaxed text-haze">
              <span lang={N.lang} className={KIND_TEXT[auxStarText(lib, s.star).kind]}>{N.starFull(s.star)}</span>
              {s.brightness ? ` (${lib.labels.brightness[s.brightness]})` : ""}{N.lang === "zh" ? ` ${auxStarText(lib, s.star).name}` : ""}
            </p>
          ))}
        </div>
      ) : null}
      {d.minor.length ? (
        <div className="flex flex-col gap-1">
          <h3 className={h3}>{t("app.chart.d_minor")}</h3>
          <p className="m-0 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] leading-relaxed text-haze">
            {d.minor.map((m) => (
              <span key={m}><span lang={N.lang} className="text-moon">{N.starFull(m)}</span> {lib.glosses.minor[m]}</span>
            ))}
          </p>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <h3 className={h3}>{t("app.chart.d_spirits")}</h3>
        <p className="m-0 flex flex-col gap-0.5 text-[13px] leading-relaxed text-haze">
          {(
            [
              [N.tags.rings[0], N.changsheng(d.spirits.changsheng), lib.glosses.changsheng[d.spirits.changsheng]],
              [N.tags.rings[1], N.boshi(d.spirits.boshi), lib.glosses.boshi[d.spirits.boshi]],
              [N.tags.rings[2], N.jiangqian(d.spirits.jiangqian), lib.glosses.jiangqian[d.spirits.jiangqian]],
              [N.tags.rings[3], N.suiqian(d.spirits.suiqian), lib.glosses.suiqian[d.spirits.suiqian]]
            ] as const
          ).map(([ring, name, gloss]) => (
            <span key={ring}>
              <span lang={N.lang} className="text-muted">{ring}</span> <span lang={N.lang} className="text-moon">{name}</span>{N.lang === "en" ? ":" : ""} {spiritGloss(gloss)}
            </span>
          ))}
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
      {layers.decade && dp ? (
        <p className="m-0 border-t border-nebula pt-2.5 text-[13px] leading-relaxed text-moon">
          <span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full" style={{ background: TEAL }} />
          {t("app.chart.d_layer_decade", { from: String(dp[0]), to: String(dp[1]), palace: palaceText(lib, layerPalace(layers.decade, p.branch)).name, stem: N.stem(layers.decade.stem), list: giving(layers.decade, N) })}
        </p>
      ) : null}
      {layers.year && when.year ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          <span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full" style={{ background: ROSE }} />
          {t("app.chart.d_layer_year", { year: String(when.year), palace: palaceText(lib, layerPalace(layers.year, p.branch)).name, stem: N.stem(layers.year.stem), list: giving(layers.year, N) })}
        </p>
      ) : null}
      {moving.length ? <p lang={N.lang} className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.d_moving", { stars: moving.join(N.lang === "zh" ? "、" : ", ") })}</p> : null}
      {lens === "trines" ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          {t("app.chart.d_trines", { a: name(BRANCHES[(i + 4) % 12]!), b: name(BRANCHES[(i + 8) % 12]!), c: name(BRANCHES[(i + 6) % 12]!) })}
        </p>
      ) : null}
      {lens === "four" ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          {t("app.chart.d_laiyin", { stem: N.stem(chart.yearStem), palace: name(laiyin(chart)), list: MUTAGENS.map((m) => sends(m, STEM_MUTAGENS[chart.yearStem][m])).join(" · ") })}
        </p>
      ) : null}
      {lens === "flying" ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          {t("app.chart.d_flying", { stem: N.stem(p.stem), list: flyFrom(chart, p.branch).map((f) => sends(f.mutagen, f.star)).join(" · ") })}
        </p>
      ) : null}
      {lens !== "trines" && selfMutagens(chart, p.branch).length ? (
        <p className="m-0 text-[13px] leading-relaxed text-moon">
          {t("app.chart.d_self", { stem: N.stem(p.stem), list: selfMutagens(chart, p.branch).map((m) => `${N.lang === "zh" ? N.mutagenMark(m) : `${N.mutagen(m)}:`} ${N.star(STEM_MUTAGENS[p.stem][m])}`).join(" · ") })}
        </p>
      ) : null}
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
  lit: ReadonlySet<Branch>;
  patterns: ReactNode;
  controls: ReactNode;
  words: ReactNode;
  simple: (note?: ReactNode) => ReactNode;
}) {
  const { chart, now, owner, lang, pick, onPick, marks, lit, patterns, controls, words, simple } = props;
  const { t } = useSession();
  const d = useMemo(() => chartDetail(chart), [chart]);
  const [when, setWhen] = useState<When>({ decade: null, year: null });
  const layers = useMemo<Layers>(() => {
    if (!when.decade) return { decade: null, year: null };
    try {
      const start = chart.lunar.year + chart.palaces[BRANCHES.indexOf(when.decade)]!.decade[0] - 1;
      const got = chartLayers(chart, when.year ?? start);
      return { decade: got.decade, year: when.year ? got.year : null };
    } catch {
      return { decade: null, year: null };
    }
  }, [chart, when]);
  const [lens, setLens] = useState<Lens>("trines");
  const luck = useMemo(() => {
    try {
      return luckPeriods(chart);
    } catch {
      return null;
    }
  }, [chart]);
  const { ref, size } = useSize();
  if (!d) return <>{simple(<p role="status" className="m-0 rounded-xl bg-accent/8 px-3 py-2 text-[13px] text-moon">{t("app.chart.detail_off")}</p>)}</>;
  const lib = ziweiLibrary(lang);
  const N = zwNames(lib, lang);
  const i = BRANCHES.indexOf(pick);
  const related = new Set(lens === "trines" ? [i + 4, i + 6, i + 8].map((n) => BRANCHES[n % 12]!) : []);
  const sel = chart.palaces[i]!;
  // The lens's arrows and the marks it puts on palaces.
  const from = lens === "four" ? laiyin(chart) : pick;
  const arrows = lens === "trines" ? [] : (lens === "four" ? MUTAGENS.map((m) => ({ mutagen: m, to: starBranch(chart, STEM_MUTAGENS[chart.yearStem][m]) })) : flyFrom(chart, pick)).filter((f) => f.to !== from).map((f) => ({ from, to: f.to, m: f.mutagen }));
  const flown = lens === "flying" ? Object.fromEntries(flyFrom(chart, pick).map((f) => [f.star, f.mutagen])) : {};
  const selfTag = (m: Mutagen) => ({ text: `${N.tags.self}${N.mutagenMark(m)}`, style: { border: `1px dotted ${ARROW[m]}`, color: ARROW[m] } });
  const lensMarks = (b: Branch): LensMarks => ({
    tags: [
      ...(lens === "four" && b === from ? [{ text: N.tags.origin, style: { border: "1px solid #E9B44C", color: "#E9B44C" } }] : []),
      ...(lens === "four" || (lens === "flying" && b === pick) ? selfMutagens(chart, b).map(selfTag) : [])
    ],
    fly: flown
  });
  return (
    <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] xl:items-start xl:gap-8">
      <div className="flex max-w-[792px] flex-col gap-3">
        {controls}
        <div role="group" aria-label={t("app.chart.lens_label")} className="grid grid-cols-3 gap-0.5 rounded-full border border-nebula bg-ink p-[3px]">
          {LENSES.map((l) => (
            <button key={l} type="button" aria-pressed={lens === l} onClick={() => setLens(l)} className={`min-h-10 rounded-full text-[13.5px] font-medium ${lens === l ? "bg-moon text-night" : "text-moon"}`}>
              {t(`app.chart.lens_${l}`)}
            </button>
          ))}
        </div>
        <div ref={ref} data-zw-grid className="relative lg:m-4">
          <Compass lib={lib} />
          <div className="chart-type grid grid-cols-4 grid-rows-[repeat(4,168px)] gap-[3px] lg:grid-rows-[repeat(4,228px)] lg:gap-[5px]">
            {chart.palaces.map((p, n) => (
              <DetailCell key={p.branch} chart={chart} p={p} d={d.palaces[n]!} lib={lib} N={N} layers={layers} lens={lensMarks(p.branch)} selected={p.branch === pick} related={related.has(p.branch)} lit={lit.has(p.branch)} marks={marks[p.branch] ?? []} onPick={() => onPick(p.branch)} />
            ))}
            <Centre chart={chart} d={d} lib={lib} N={N} now={now} owner={owner} />
          </div>
          <Overlay pick={pick} lens={lens} arrows={arrows} size={size} />
        </div>
        <MutagenLegend lib={lib} lang={lang} />
        {lens === "trines" ? null : <p className="m-0 text-[12px] leading-relaxed text-haze">{t(lens === "four" ? "app.chart.lens_key_four" : "app.chart.lens_key_flying")}</p>}
        <LayerKey layers={layers} N={N} />
        <Timeline chart={chart} now={now} when={when} N={N} onWhen={(w, b) => { setWhen(w); if (b) onPick(b); }} />
        {luck ? <Luck luck={luck} day={d.pillars[2]!} nowYear={now?.lunar ? now.lunar.year : null} lib={lib} N={N} /> : null}
        {patterns}
      </div>
      <section aria-live="polite" className="flex max-w-[792px] flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4 lg:p-5 xl:sticky xl:top-10">
        {words}
        <DetailWords chart={chart} p={sel} d={d.palaces[i]!} lib={lib} N={N} layers={layers} when={when} lens={lens} />
      </section>
    </div>
  );
}
