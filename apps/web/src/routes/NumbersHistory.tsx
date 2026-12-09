import { formatDate } from "@astro/copy/dates";
import type { FourDigitPick, SetPick } from "@astro/numbers";
import { ApiError } from "../api";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { Disclaimer, Header, help } from "./Numbers";
import { PassNeeded } from "./NumbersDate";

// Your last 90 days (Numbers Part B2): the days opened with a Daily pass, as they were on the day.

interface Day {
  date: string;
  numberOfTheDay: number;
  personalDay: number;
  fourDigit: FourDigitPick | null;
  set: SetPick | null;
}

export default function NumbersHistoryPage() {
  const { t, user, features } = useSession();
  useTitle(t("app.numbers.history_title"));
  const { data, error } = useData<{ days: Day[] }>(user && features?.numbers ? "/api/numbers/history" : null);
  if (!features?.numbers || !user) return <Failed error={new ApiError(404, "not_found")} />;
  return (
    <div data-page className="flex max-w-[560px] flex-col gap-5">
      <Header eyebrow={t("app.numbers.date_eyebrow")} title={t("app.numbers.history_title")} intro={t("app.numbers.history_intro")} />
      {error?.status === 402 ? (
        <PassNeeded />
      ) : error ? (
        <Failed error={error} />
      ) : !data ? (
        <Loading />
      ) : data.days.length === 0 ? (
        <p className={help}>{t("app.numbers.history_empty")}</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {data.days.map((d) => (
            <li key={d.date} className="flex items-center gap-4 border-b border-nebula py-3">
              <div className="flex size-11 flex-none items-center justify-center rounded-full border border-accent text-lg" aria-hidden="true">{d.numberOfTheDay}</div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h2 className="m-0 text-[15px] font-semibold">
                  {formatDate(d.date, "UTC", t.locale)}
                  <span className="sr-only">
                    , {t("app.numbers.day_label")}: {d.numberOfTheDay}
                  </span>
                </h2>
                <p className="m-0 font-mono text-[11px] uppercase tracking-[0.06em] text-haze">{t("app.numbers.personal_day", { n: String(d.personalDay) })}</p>
                <dl className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px]">
                  {d.fourDigit ? (
                    <div className="flex gap-1.5">
                      <dt className="text-haze">{t("app.numbers.history_four")}</dt>
                      <dd className="m-0 font-mono tracking-[0.06em]">{d.fourDigit.value}</dd>
                    </div>
                  ) : null}
                  {d.set ? (
                    <div className="flex gap-1.5">
                      <dt className="text-haze">{t("app.numbers.history_set")}</dt>
                      <dd className="m-0 font-mono tracking-[0.04em]">
                        {d.set.main.join(" ")} {t("app.numbers.extra", { n: String(d.set.extra) })}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Disclaimer />
    </div>
  );
}
