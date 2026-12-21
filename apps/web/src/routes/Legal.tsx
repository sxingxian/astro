import type { Doc } from "@astro/copy";
import { DocView } from "@/components/DocView";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { formatDate } from "@astro/copy/dates";

// Ported from apps/app/components/LegalPageView.tsx (same markup); data from GET /api/legal/:kind.
const TITLE = { terms: "app.legal.terms_meta", privacy: "app.legal.privacy_meta", guidelines: "app.legal.guidelines_meta" } as const;

export default function LegalPage({ page }: { page: "terms" | "privacy" | "guidelines" }) {
  const { t } = useSession();
  useTitle(t(TITLE[page]));
  const { data: legal, error } = useData<{ doc: Doc; version: number; publishedAt: string | null }>(`/api/legal/${page}`);
  if (error) return <Failed error={error} />;
  if (!legal) return <Loading />;
  return (
      <article data-page className="legal flex page-narrow flex-col gap-6">
        {/* Legal pages stay English until the lawyer approves a Chinese version (owner, 1 Dec). */}
        {t.locale === "zh" ? <p role="note" className="m-0 rounded-xl border border-accent/25 bg-accent/5 px-4 py-3 text-sm leading-relaxed">{t("app.legal.english_note")}</p> : null}
        <div lang="en-GB" className="contents">
          <DocView doc={legal.doc} />
        </div>
        {page === "guidelines" ? <p className="m-0 text-sm"><a href="/how-we-read">{t("app.how.meta")}</a></p> : null}
        {legal.version > 0 && legal.publishedAt ? (
          <p className="m-0 text-sm text-muted">{t("app.legal.updated", { date: formatDate(legal.publishedAt, "UTC", t.locale) })}</p>
        ) : null}
      </article>
  );
}
