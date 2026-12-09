import { formatDate } from "@astro/copy/dates";
import { auxStarText, mainStarText, palaceText, ziweiLibrary } from "@astro/meanings/ziwei";
import { MAIN_STARS, type Mutagen, type Palace, type Star } from "@astro/ziwei";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { MutagenChip } from "../ziwei/ChartGrid";

// A saved monthly reading or daily insight (Part C3), drawn again from its keys and Astro's library.
interface Entry {
  kind: "month" | "day";
  period: string;
  localDay: string;
  data: { palace: Palace; help: { star: Star; palace: Palace } | null; watch: { star: Star; palace: Palace } | null; lunar?: { month: number; leap: boolean } };
  leanOn: string | null;
}

export default function ZiweiEntry() {
  const { t } = useSession();
  useTitle(t("app.chart.entry_meta"));
  const { id = "" } = useParams();
  const { data: e, error } = useData<Entry>(`/api/ziwei/entry/${encodeURIComponent(id)}`);
  if (error) return <Failed error={error} />;
  if (!e) return <Loading />;
  const locale = t.locale === "zh" ? "zh" : "en";
  const lib = ziweiLibrary(locale);
  const name = (p: Palace) => palaceText(lib, p).name;
  const star = (s: Star) => ((MAIN_STARS as readonly string[]).includes(s) ? mainStarText(lib, s as never) : auxStarText(lib, s as never)).pinyin;
  const month = e.kind === "month";
  const part = (title: string, body: string, line?: { star: Star; palace: Palace } | null, m?: Mutagen) => (
    <div className="flex flex-col gap-1">
      <h2 className="eyebrow text-accent">{title}</h2>
      {line ? <p className="m-0 text-[13px] text-haze">{m ? <MutagenChip m={m} className="mr-1.5" /> : null}{t("app.chart.lands_on", { star: star(line.star), palace: name(line.palace) })}</p> : null}
      <p className="m-0 text-[15px] leading-relaxed">{body}</p>
    </div>
  );
  const { help, watch } = e.data;
  return (
    <div data-page className="flex max-w-[560px] flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{t(month ? "app.chart.month_eyebrow" : "app.chart.day_eyebrow")} · {formatDate(e.localDay, "UTC", locale)}</p>
        <h1 className="m-0 font-display text-[30px] font-medium">{t(month ? "app.chart.month_title" : "app.chart.day_title", { palace: name(e.data.palace) })}</h1>
      </div>
      <section className="flex flex-col gap-4">
        {part(t(month ? "app.chart.focus" : "app.chart.lean_on"), month ? lib.timing.monthFocus[e.data.palace] : (e.leanOn ?? ""))}
        {help ? part(t("app.chart.help"), lib.timing.mutagenInPalace.lu[help.palace], help, "lu") : null}
        {watch ? part(t(month ? "app.chart.watch" : "app.chart.go_easy"), lib.timing.mutagenInPalace.ji[watch.palace], watch, "ji") : null}
      </section>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.chart.footer")}</p>
      <a href="/journal" className="btn-ghost self-start">{t("app.tabs.journal")}</a>
    </div>
  );
}
