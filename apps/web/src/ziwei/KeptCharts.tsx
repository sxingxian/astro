import type { StoredBirth, ZiweiChart } from "@astro/ziwei";
import { useData } from "../data";
import { useSession } from "../session";

export type Relation = "partner" | "parent" | "child" | "sibling" | "friend" | "other";
export const RELATIONS: readonly Relation[] = ["partner", "parent", "child", "sibling", "friend", "other"];
export const PEOPLE_MAX = 5;

export interface Kept {
  id: string;
  label: string;
  relation: Relation;
  birth: StoredBirth;
  chart: ZiweiChart;
  createdAt: string;
  editableUntil: string | null;
}

/** Part 6, board R5: the charts the person keeps for family and friends, on the Chart tab. */
export function KeptCharts() {
  const { t } = useSession();
  const { data } = useData<{ people: Kept[] }>("/api/ziwei/people");
  if (!data) return null;
  const full = data.people.length >= PEOPLE_MAX;
  return (
    <section aria-labelledby="zw-people" className="flex page-narrow flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="zw-people" className="m-0 text-[19px] font-semibold">{t("app.chart.people_title")}</h2>
        {full ? null : <a href="/chart/people/new" className="btn-ghost min-h-11 px-4">{t("app.chart.people_add")}</a>}
      </div>
      <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t(full ? "app.chart.people_full" : "app.chart.people_intro")}</p>
      {data.people.length ? (
        <ul className="m-0 flex list-none flex-col rounded-[16px] border border-nebula bg-ink p-0">
          {data.people.map((p) => (
            <li key={p.id} className="border-t border-nebula first:border-t-0">
              <a href={`/chart/people/${p.id}`} aria-label={t("app.chart.people_open", { name: p.label })} className="flex items-center justify-between gap-3 px-4 py-3 text-moon no-underline">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[15px]">{p.label}</span>
                  <span className="text-[12.5px] text-muted">{t(`app.chart.rel_${p.relation}`)}</span>
                </span>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="flex-none text-accent"><path d="m9 6 6 6-6 6" /></svg>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
