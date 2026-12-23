import { palaceText, patternText, zwNames, type ZiweiLibrary, type ZiweiNames } from "@astro/meanings/ziwei";
import { BRANCHES, type Branch, type FoundPattern, type PatternKey, type Softener, type ZiweiChart, PATTERN_ZH } from "@astro/ziwei";
import { useSession } from "../session";
import type { Lang } from "./ChartGrid";

/** Where each softener sits inside the pattern: "Fire in the Tiger" / "寅宫火星", and "Friction on Artist in the Dragon" / "辰宫文曲化忌". */
function softenerLabels(chart: ZiweiChart, p: FoundPattern, N: ZiweiNames): string[] {
  const at = (b: Branch) => chart.palaces[BRANCHES.indexOf(b)]!;
  const say = (name: string, b: Branch) => (N.lang === "zh" ? `${N.branch(b)}宫${name}` : `${name} in the ${N.branch(b)}`);
  return p.softenedBy.flatMap((s: Softener) =>
    p.palaces.flatMap((b) => {
      const all = [...at(b).main, ...at(b).aux];
      if (s === "hua_ji") return all.filter((x) => x.mutagen === "ji").map((x) => say(N.lang === "zh" ? `${N.star(x.star)}化忌` : `${N.mutagen("ji")} on ${N.star(x.star)}`, b));
      return all.some((x) => x.star === s) ? [say(N.star(s), b)] : [];
    })
  );
}

/** Brings the chart into view when a lit pattern's palaces would be off screen (phones: the list sits below it). */
function showChart() {
  const grid = document.querySelector("[data-zw-grid]");
  if (!grid) return;
  const r = grid.getBoundingClientRect();
  if (r.top >= 0 && r.bottom <= window.innerHeight) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  grid.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
}

/** R2: the classic patterns (格局) in the chart. Tapping one lights its palaces on the chart above. */
export function Patterns({ chart, found, lib, lang, lit, onLight }: { chart: ZiweiChart; found: FoundPattern[]; lib: ZiweiLibrary; lang: Lang; lit: PatternKey | null; onLight: (k: PatternKey | null) => void }) {
  const { t } = useSession();
  const N = zwNames(lib, lang);
  return (
    <section aria-labelledby="zw-patterns" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="zw-patterns" className="m-0 text-lg font-medium">{t("app.chart.patterns_title")}</h2>
        <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t(found.length ? "app.chart.patterns_intro" : "app.chart.patterns_none")}</p>
      </div>
      {found.map((p) => {
        const words = patternText(lib, p.key);
        const on = lit === p.key;
        const where = p.palaces.map((b) => lang === "zh" ? `${palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name} ${N.branch(b)}` : `${palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name} (${N.branch(b)})`).join(" · ");
        const soft = softenerLabels(chart, p, N);
        return (
          <button
            key={p.key}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onLight(on ? null : p.key);
              if (!on) showChart();
            }}
            className={`flex flex-col gap-2 rounded-[16px] border p-4 text-left text-moon transition-colors ${on ? "border-ok bg-[#0F1A22]" : "border-nebula bg-ink"}`}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[16.5px] font-medium leading-snug">
                  {/* English: the English name only (owner, 23 Dec); 中文: the classic name. */}
                  {lang === "zh" ? <span lang="zh">{PATTERN_ZH[p.key]}</span> : words.name}
                </span>
                <span className="text-[12px] text-muted">{where}</span>
              </span>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${p.kind === "favourable" ? "border-ok/60 text-ok" : "border-gold/60 text-gold"}`}>
                {t(p.kind === "favourable" ? "app.chart.pattern_favourable" : "app.chart.pattern_worth")}
              </span>
            </span>
            <span className="text-[14px] leading-relaxed">{words.text}</span>
            {p.kind === "favourable" ? (
              <span className={`text-[12.5px] leading-snug ${soft.length ? "text-gold" : "text-haze"}`}>
                {soft.length ? t("app.chart.pattern_softened", { stars: soft.join(lang === "zh" ? "、" : ", ") }) : t("app.chart.pattern_full")}
              </span>
            ) : null}
          </button>
        );
      })}
      {found.length ? <p className="m-0 text-[12px] leading-relaxed text-muted">{t("app.chart.pattern_how")}</p> : null}
    </section>
  );
}
