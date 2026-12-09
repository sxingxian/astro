import { formatDate, weekdayOf } from "@astro/copy/dates";
import { localDay } from "@astro/draw";
import type { DateResult } from "@astro/numbers";
import { useState } from "react";
import { localTimeZone } from "@/lib/client";
import { ApiError } from "../api";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { Disclaimer, EL_KEYS, Header, help, PickList, Segmented, type Pick } from "./Numbers";

// Numbers for the date (board N9): from the date alone, the same for everyone; Daily pass only, today to 6 days ahead.

const PLANET_KEYS = {
  sun: "app.numbers.planet_sun",
  moon: "app.numbers.planet_moon",
  mars: "app.numbers.planet_mars",
  mercury: "app.numbers.planet_mercury",
  jupiter: "app.numbers.planet_jupiter",
  venus: "app.numbers.planet_venus",
  saturn: "app.numbers.planet_saturn"
} as const;

const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const noon = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

/** No pass (or it ran out): say so, and point back to the Numbers tab where it's sold. */
export function PassNeeded() {
  const { t } = useSession();
  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-nebula bg-ink p-4">
      <p className="m-0 text-[14.5px]">{t("app.numbers.pass_needed")}</p>
      <a href="/numbers" className="btn-primary min-h-12">{t("app.numbers.pass_see")}</a>
    </div>
  );
}

export default function NumbersDatePage() {
  const { t, user, features } = useSession();
  useTitle(t("app.numbers.date_title"));
  const today = localDay(new Date(), user?.timeZone ?? localTimeZone());
  const days = Array.from({ length: 7 }, (_, i) => plusDays(today, i));
  const [date, setDate] = useState(today);
  const [format, setFormat] = useState<"four" | "sets">("four");
  const { data, error } = useData<DateResult>(user && features?.numbers ? `/api/numbers/date/${date}` : null);
  if (!features?.numbers || !user) return <Failed error={new ApiError(404, "not_found")} />;
  const picks: Pick[] = !data ? [] : format === "four" ? data.fourDigit.map((p, i) => ({ kind: "four", rank: i + 1, p })) : data.sets.map((p, i) => ({ kind: "sets", rank: i + 1, p }));

  return (
    <div data-page className="flex max-w-[560px] flex-col gap-5">
      <Header eyebrow={t("app.numbers.date_eyebrow")} title={t("app.numbers.date_title")} intro={t("app.numbers.date_intro")} />
      {error?.status === 402 ? (
        <PassNeeded />
      ) : error ? (
        <Failed error={error} />
      ) : (
        <>
          <div role="radiogroup" aria-label={t("app.numbers.date_label")} className="flex gap-1.5">
            {days.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={d === date}
                aria-label={formatDate(d, "UTC", t.locale)}
                onClick={() => setDate(d)}
                className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs text-moon ${d === date ? "border-[1.5px] border-accent bg-accent/8" : "border border-nebula bg-ink"}`}
              >
                <span className="text-haze">{weekdayOf(noon(d), "UTC", t.locale, true)}</span>
                <span className="text-[15px]">{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
          {!data ? (
            <Loading />
          ) : (
            <>
              <dl className="m-0 grid grid-cols-3 gap-2">
                {[
                  [t("app.numbers.universal_day"), String(data.universalDay)],
                  [weekdayOf(noon(data.date), "UTC", t.locale), t("app.numbers.planet", { planet: t(PLANET_KEYS[data.planetName]), n: String(data.planet) })],
                  [t("app.numbers.day_pillar"), `${data.stem}${data.branch} ${t(EL_KEYS[data.stemElement])}`]
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-1 rounded-xl border border-nebula bg-ink p-3">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-haze">{k}</dt>
                    <dd className="m-0 text-base">{v}</dd>
                  </div>
                ))}
              </dl>
              <section aria-labelledby="dn-h" className="flex items-center gap-4">
                <div className="flex size-[60px] flex-none items-center justify-center rounded-full border-[1.5px] border-accent text-[28px] font-medium" aria-hidden="true">{data.numberOfTheDay}</div>
                <div className="flex flex-col gap-0.5">
                  <h2 id="dn-h" className="m-0 text-[15px] font-semibold">
                    {t("app.numbers.date_number")}
                    <span className="sr-only">: {data.numberOfTheDay}</span>
                  </h2>
                  <p className={help}>{t("app.numbers.date_number_line", { n: String(data.universalDay) })}</p>
                </div>
              </section>
              <Segmented label={t("app.numbers.format_label")} value={format} options={[["four", t("app.numbers.format_four")], ["sets", t("app.numbers.format_sets")]] as const} onChange={setFormat} />
              <PickList picks={picks} />
            </>
          )}
        </>
      )}
      <Disclaimer />
    </div>
  );
}
