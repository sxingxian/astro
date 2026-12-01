import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";

type PromiseData = { title: string; items: { title: string; body: string }[] };

const STAR = "M12 2l1.8 7.2L21 12l-7.2 1.8L12 21l-1.8-7.2L3 12l7.2-1.8z";

/** T1: the Astro promise, the landing page's four promises (one wording for both, edited in the portal). */
export default function PromisePage() {
  const { t } = useSession();
  useTitle(t("app.promise.meta"));
  const { data, error } = useData<PromiseData>(`/api/promise?locale=${t.locale ?? "en"}`);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return (
    <article data-page className="flex max-w-[640px] flex-col gap-3">
      <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} fill="none" stroke="#D8B46A" strokeWidth="1.4" strokeLinejoin="round" /></svg>
      <h1 className="m-0 font-display text-[clamp(2rem,8vw,2.75rem)] font-medium leading-tight">{data.title}</h1>
      <ol className="m-0 mt-2 flex list-none flex-col p-0">
        {data.items.map((item, i) => (
          <li key={i} className="flex flex-col gap-1.5 border-t border-gold/10 py-4">
            <h2 className="m-0 font-display text-xl font-medium leading-snug">{item.title}</h2>
            <p className="m-0 text-[15px] leading-relaxed text-haze">{item.body}</p>
            {i === 3 ? <a href="/account#privacy" className="self-start text-sm">{t("app.promise.privacy_link")}</a> : null}
          </li>
        ))}
      </ol>
      <p className="m-0 text-xs leading-relaxed text-muted">
        {t("app.promise.details_before")} <a href="/privacy">{t("app.promise.privacy_notice")}</a> {t("app.promise.details_and")} <a href="/terms">{t("app.promise.terms")}</a>.
      </p>
    </article>
  );
}
