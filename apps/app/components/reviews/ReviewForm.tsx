"use client";

import type { PaidView } from "@astro/app-core/paid/checkout";
import { formatDate } from "@astro/copy/dates";
import { postJson } from "@/lib/client";
import { useState } from "react";
import { useLocale, useT } from "../CopyProvider";

/** "How was this reading?" (mockup B3): stars and an optional short comment, once per delivered reader reading. */
export function ReviewForm({ view, onChange, timeZone }: { view: Pick<PaidView, "id" | "review" | "readerName">; onChange: () => Promise<unknown>; timeZone?: string }) {
  const t = useT();
  const locale = useLocale();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = view.review;
  if (!r) return null;
  const name = view.readerName ?? t("app.paid.reader_fallback");

  async function send(path: "review" | "review/delete", body: unknown) {
    setBusy(true);
    setError(null);
    const res = await postJson(`/api/ask/${encodeURIComponent(view.id)}/${path}`, body);
    if (!res.ok && res.status !== 409) setError(res.data.error === "contact" ? t("app.reviews.contact") : res.data.error === "hidden" ? t("app.reviews.hidden") : t("app.common.went_wrong"));
    await onChange();
    setBusy(false);
  }

  if (r.mine)
    return (
      <section aria-labelledby="review-h" className="panel flex flex-col gap-2 p-5">
        <h2 id="review-h" className="m-0 text-base font-semibold">
          {t("app.reviews.thanks", { name })}
        </h2>
        <p className="m-0 text-accent" aria-label={t("app.reviews.star", { n: String(r.mine.stars) })}>
          {"★".repeat(r.mine.stars)}
          <span className="text-accent/30">{"★".repeat(5 - r.mine.stars)}</span>
        </p>
        {r.mine.comment ? <p className="m-0 text-sm leading-relaxed text-haze">{r.mine.comment}</p> : null}
        <div className="actions">
          <button type="button" className="btn-ghost" disabled={busy} aria-busy={busy || undefined} onClick={() => void send("review/delete", {})}>
            {t("app.reviews.delete")}
          </button>
        </div>
      </section>
    );
  if (!r.open) return null;
  return (
    <form aria-labelledby="review-h" className="panel flex flex-col gap-3 p-5" onSubmit={(e) => (e.preventDefault(), void send("review", { stars, ...(r.commentsOn && comment.trim() ? { comment: comment.trim() } : {}) }))}>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend id="review-h" className="mb-1 p-0 text-base font-semibold">
          {t("app.reviews.title")}
        </legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex size-11 cursor-pointer items-center justify-center rounded-xl text-[28px] leading-none has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
              <input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" />
              <span aria-hidden="true" className={n <= stars ? "text-accent" : "text-accent/30"}>
                ★
              </span>
              <span className="sr-only">{t("app.reviews.star", { n: String(n) })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {r.commentsOn ? (
        <label className="flex flex-col gap-1.5 text-sm text-haze">
          {t("app.reviews.comment")}
          <textarea className="input min-h-20 resize-none" maxLength={280} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
      ) : null}
      <p className="m-0 text-xs leading-relaxed text-muted">
        {t("app.reviews.note", { name })} {r.until ? t("app.reviews.until", { date: formatDate(r.until, timeZone, locale) }) : null}
      </p>
      {error ? (
        <p role="alert" className="m-0 text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="actions">
        <button type="submit" className="btn-primary" disabled={busy || stars === 0} aria-busy={busy || undefined}>
          {t("app.reviews.post")}
        </button>
      </div>
    </form>
  );
}
