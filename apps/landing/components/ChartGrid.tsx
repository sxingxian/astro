import { wording, type Locale } from "@/content/copy";
import { sampleChart, type SamplePalace } from "@/content/site";

/**
 * The sample Zi Wei chart: twelve palaces around a square, the centre showing the decade and this month. Life is
 * edged in gold (gold is for the cards; here the chart plays that part), Career is this month's palace. Each cell
 * carries its place in the ring and in the grid, so the motion can light them up in order or fly them out from the
 * centre. Pictures only: screen readers get one label for the whole chart.
 */
export function ChartGrid({ lang, cell, stars = true, centre = true, anim, className = "" }: {
  lang: Locale;
  /** Cell size in px. */
  cell: number;
  stars?: boolean;
  centre?: boolean;
  /** data-anim for the cells; the centre gets the same name with "-centre". */
  anim?: string;
  className?: string;
}) {
  const { copy } = wording(lang);
  const name = (p: SamplePalace) => copy(`landing.ziwei.p_${p}`);
  const small = cell < 70;
  return (
    <div role="img" aria-label={copy("landing.ziwei.chart_label")} className={`chart-grid ${className}`} style={{ gridTemplateColumns: `repeat(4, ${cell}px)`, gridTemplateRows: `repeat(4, ${cell}px)` }}>
      {sampleChart.map((p) => (
        <div
          key={p.palace}
          className={`chart-cell ${p.palace === "life" ? "chart-cell--life" : ""} ${p.palace === "career" ? "chart-cell--now" : ""}`}
          style={{ gridRow: p.row, gridColumn: p.col }}
          data-anim={anim}
          data-ring={p.ring}
          data-row={p.row}
          data-col={p.col}
        >
          {small ? null : <b>{name(p.palace)}</b>}
          {stars && !small ? <span lang="zh-Hans">{p.stars}</span> : null}
        </div>
      ))}
      <div className="chart-centre" data-anim={anim ? `${anim}-centre` : undefined}>
        {centre && !small ? (
          <>
            <span className="font-mono text-accent">{copy("landing.ziwei.centre_decade")}</span>
            <span className="font-mono">{copy("landing.ziwei.centre_month")}</span>
          </>
        ) : (
          <span lang="zh-Hans">紫微</span>
        )}
      </div>
    </div>
  );
}
