import { auxStarText, birthMutagens, mainStarText, palaceReadings, palaceText, type ZiweiLibrary } from "@astro/meanings/ziwei";
import { BRANCH_ZH, MAIN_STARS, MUTAGENS, PATTERN_ZH, type FoundPattern, type MainStar, type Palace, type Star, type ZiweiChart } from "@astro/ziwei";
import { useMemo } from "react";
import { useSession } from "../session";
import type { Lang } from "./ChartGrid";

const isMain = (s: Star): s is MainStar => (MAIN_STARS as readonly string[]).includes(s);

/**
 * R3: the whole chart read together (命盘分析), from the library alone: a few-line summary, then every palace by its
 * star group, one line each, opening to the full meaning. `only` limits the palaces (guests see three).
 */
export function FullReading({ chart, lib, lang, patterns, only }: { chart: ZiweiChart; lib: ZiweiLibrary; lang: Lang; patterns: FoundPattern[]; only?: readonly Palace[] }) {
  const { t } = useSession();
  const rows = useMemo(() => palaceReadings(lib, chart), [lib, chart]);
  const hua = useMemo(() => birthMutagens(chart), [chart]);
  const palaceName = (p: Palace) => palaceText(lib, p).name;
  const starName = (s: Star) => (isMain(s) ? mainStarText(lib, s) : auxStarText(lib, s)).pinyin;
  const at = (m: (typeof MUTAGENS)[number]) => (lang === "zh" ? `${palaceName(hua[m].palace)}（${starName(hua[m].star)}）` : `${palaceName(hua[m].palace)} (${starName(hua[m].star)})`);
  const body = chart.palaces.find((p) => p.branch === chart.bodyBranch)!.palace;
  const shown = only ? rows.filter((r) => only.includes(r.palace)) : rows;

  return (
    <section aria-labelledby="zw-full" className="flex flex-col gap-3">
      <h2 id="zw-full" className="m-0 text-lg font-medium">{t("app.chart.full_title")}</h2>
      <div className="flex flex-col gap-2 rounded-[16px] border border-nebula bg-ink p-4">
        <h3 className="eyebrow">{t("app.chart.full_summary")}</h3>
        <p className="m-0 text-[14.5px] leading-relaxed">{rows[0]!.lead}</p>
        <p className="m-0 text-[14px] leading-relaxed text-haze">
          {body === "life" ? t("app.chart.full_body_life") : t("app.chart.full_body", { palace: palaceName(body) })}{lang === "zh" ? "" : " "}
          {t("app.chart.full_hua", { lu: at("lu"), quan: at("quan"), ke: at("ke"), ji: at("ji") })}
        </p>
        {patterns.length ? <p className="m-0 text-[14px] leading-relaxed text-haze">{t("app.chart.full_patterns", { names: patterns.map((p) => PATTERN_ZH[p.key]).join(lang === "zh" ? "、" : " · ") })}</p> : null}
      </div>
      <div className="flex flex-col rounded-[16px] border border-nebula bg-ink px-4 pb-1 pt-3">
        <h3 className="eyebrow pb-1">{t("app.chart.full_palaces")}</h3>
        {shown.map((r) => {
          const stars = r.stars.map((s) => mainStarText(lib, s).pinyin).join(lang === "zh" ? "、" : " · ");
          const rest = r.text.slice(r.lead.length).trim();
          return (
            <details key={r.palace} className="group border-t border-nebula py-3 first-of-type:border-t-0">
              <summary className="grid cursor-pointer list-none grid-cols-[76px_1fr_auto] items-start gap-3 [&::-webkit-details-marker]:hidden">
                <span className="flex flex-col">
                  <span className="text-[15px]">{palaceName(r.palace)}</span>
                  <span className="font-mono text-[10px] text-muted">{BRANCH_ZH[r.branch]}</span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[13px] text-accent">{r.borrowed ? t("app.chart.full_borrowed", { stars }) : stars}</span>
                  <span className="text-[13.5px] leading-snug text-haze">{r.lead}</span>
                </span>
                {rest ? (
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mt-1 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"><path d="m6 9 6 6 6-6" /></svg>
                ) : <span />}
                <span className="sr-only">{t("app.chart.full_open")}</span>
              </summary>
              {rest ? <p className="m-0 mt-2 text-[14px] leading-relaxed sm:pl-[88px]">{rest}</p> : null}
            </details>
          );
        })}
      </div>
    </section>
  );
}
