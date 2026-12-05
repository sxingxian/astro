"use client";

import type { ReaderReviews } from "@astro/app-core/reviews";
import { formatMonth } from "@astro/copy/dates";
import { useEffect, useRef, useState } from "react";
import { useLocale, useT } from "../CopyProvider";

/** A reader's reviews (mockup B4): average, count and the newest shown comments, as a sheet. Never who wrote them. */
export function ReviewsSheet({ readerId, name, open, onClose }: { readerId: string; name: string; open: boolean; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ReaderReviews | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    fetch(`/api/readers/${encodeURIComponent(readerId)}/reviews`, { credentials: "same-origin", headers: { accept: "application/json" } })
      .then((res) => (res.ok ? (res.json() as Promise<ReaderReviews>) : Promise.reject(new Error(String(res.status)))))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, readerId]);

  return (
    <dialog ref={ref} aria-labelledby="reviews-h" onClose={onClose} className="m-auto mb-0 max-h-[100dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl border-t border-accent/30 bg-[#0E1424] p-0 text-moon backdrop:bg-night/70 sm:mb-auto sm:rounded-3xl sm:border">
      <div className="flex flex-col gap-3.5 px-5 pb-7 pt-3">
        <span aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-accent/35 sm:hidden" />
        <div className="flex items-center justify-between gap-3">
          <h2 id="reviews-h" className="m-0 font-display text-[26px] font-medium">
            {t("app.reviews.sheet_title", { name })}
          </h2>
          <button type="button" aria-label={t("app.log.close")} onClick={onClose} className="flex size-11 flex-none items-center justify-center rounded-xl text-haze">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {failed ? (
          <p role="alert" className="m-0 text-sm text-error">
            {t("app.common.went_wrong")}
          </p>
        ) : data && data.average !== null ? (
          <>
            <p className="m-0 text-sm text-haze">{t("app.reviews.summary", { average: data.average.toFixed(1), count: String(data.count) })}</p>
            {data.items.length ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {data.items.map((i, k) => (
                  <li key={k} className="flex flex-col gap-1 rounded-[14px] border border-accent/15 p-3.5">
                    <span className="text-accent" aria-label={t("app.reviews.star", { n: String(i.stars) })}>
                      {"★".repeat(i.stars)}
                      <span className="text-accent/30">{"★".repeat(5 - i.stars)}</span>
                    </span>
                    <p className="m-0 text-sm leading-relaxed">{i.comment}</p>
                    <span className="text-xs text-muted">{t("app.reviews.verified", { month: formatMonth(i.month, locale) })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-sm text-haze">{t("app.reviews.no_comments")}</p>
            )}
          </>
        ) : null}
      </div>
    </dialog>
  );
}
