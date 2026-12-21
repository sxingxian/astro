import { auxStarText, mainStarText, mutagenText, palaceText, togetherReading, ziweiLibrary, type CrossLine } from "@astro/meanings/ziwei";
import { MAIN_STARS, type Palace, type Star, type ZiweiChart } from "@astro/ziwei";
import { useMemo } from "react";
import { useData } from "../data";
import { useSession } from "../session";
import { MutagenChip } from "./ChartGrid";
import type { Relation } from "./KeptCharts";

/** The palace of your own chart a relationship is read from (夫妻 for a partner, 父母 for a parent…). */
export const RELATION_PALACE: Record<Relation, Palace> = { partner: "partner", parent: "parents", child: "children", sibling: "siblings", friend: "friends", other: "friends" };

const isMain = (s: Star) => (MAIN_STARS as readonly string[]).includes(s);

/**
 * Part 7, board R6: how your chart and a kept chart meet (合盘), from the library alone: your palace for this
 * relationship against their Life palace, where each birth year's 化禄 and 化忌 land in the other chart, and the
 * palaces both charts light up. Never a score or a verdict on the relationship.
 */
export function Together({ me, them, name, relation, personId }: { me: ZiweiChart | null; them: ZiweiChart; name: string; relation: Relation; personId: string }) {
  const { t } = useSession();
  // The paid Together reading (Part 7, AI only): offered only while it's on sale.
  const { data: ask } = useData<{ state: string; prices: Record<string, number | null> }>(me ? "/api/ziwei/ask" : null);
  const selling = ask && (ask.state === "open" || ask.state === "limit") && ask.prices.pair != null;
  const lang = t.locale === "zh" ? "zh" : "en";
  const lib = ziweiLibrary(lang);
  const r = useMemo(() => (me ? togetherReading(lib, me, them, lang) : null), [lib, me, them, lang]);
  const card = "flex flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4 lg:p-5";
  const head = (
    <div className="flex flex-col gap-1">
      <h2 id="zw-together" className="m-0 text-[19px] font-semibold">{t("app.chart.together_title")}</h2>
      <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t("app.chart.together_intro")}</p>
    </div>
  );
  if (!me || !r) {
    return (
      <section aria-labelledby="zw-together" className="flex page-narrow flex-col gap-3">
        {head}
        <p className="m-0 text-sm text-haze">{t("app.chart.together_no_chart")}</p>
        <a href="/chart" className="btn-ghost self-start">{t("app.chart.build")}</a>
      </section>
    );
  }
  const pName = (p: Palace) => palaceText(lib, p).name;
  const sName = (s: Star) => (isMain(s) ? mainStarText(lib, s as never) : auxStarText(lib, s as never)).pinyin;
  const stars = (c: ZiweiChart, p: Palace) => c.palaces.find((x) => x.palace === p)!.main.map((s) => sName(s.star)).join(lang === "zh" ? "、" : " · ") || t("app.chart.together_empty");
  const mine = RELATION_PALACE[relation];
  const line = (x: CrossLine) => (
    <div key={x.mutagen} className="flex flex-col gap-1 border-t border-nebula pt-2.5">
      <span className="flex items-center gap-2 text-[13px] text-haze">
        <MutagenChip m={x.mutagen} /> {mutagenText(lib, x.mutagen).name} · {sName(x.star)} · {pName(x.palace)}
      </span>
      <span className="text-[14px] leading-relaxed">{x.text}</span>
    </div>
  );

  return (
    <section aria-labelledby="zw-together" className="flex page-narrow flex-col gap-3">
      {head}
      <div className={card}>
        <div className="grid grid-cols-2 gap-3">
          <span className="flex flex-col gap-0.5">
            <span className="text-[12.5px] text-muted">{t("app.chart.together_your_palace", { palace: pName(mine) })}</span>
            <span className="text-[15px] text-accent">{stars(me, mine)}</span>
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[12.5px] text-muted">{t("app.chart.together_their_life", { name })}</span>
            <span className="text-[15px] text-accent">{stars(them, "life")}</span>
          </span>
        </div>
      </div>
      <div className={card}>
        <h3 className="m-0 text-[13px] font-semibold text-haze">{t("app.chart.together_mine", { name })}</h3>
        {r.mine.map(line)}
      </div>
      <div className={card}>
        <h3 className="m-0 text-[13px] font-semibold text-haze">{t("app.chart.together_theirs", { name })}</h3>
        {r.theirs.map(line)}
      </div>
      {r.shared.length ? <p className="m-0 text-[14px] leading-relaxed text-haze">{t("app.chart.together_shared", { palaces: r.shared.map(pName).join(lang === "zh" ? "、" : ", ") })}</p> : null}
      {selling ? (
        <div className="flex flex-col gap-2.5 rounded-[16px] border border-accent/35 bg-ink p-4">
          <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t("app.chart.together_deeper")}</p>
          <a href={`/chart/ask?scope=pair&person=${encodeURIComponent(personId)}`} className="btn-primary min-h-11 self-start px-5">{t("app.chart.together_deeper_btn")}</a>
        </div>
      ) : null}
    </section>
  );
}
