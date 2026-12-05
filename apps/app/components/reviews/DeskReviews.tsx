"use client";

import type { DeskReviews as Data } from "@astro/app-core/reviews";
import { formatMonth } from "@astro/copy/dates";
import { postJson } from "@/lib/client";
import { useEffect, useState } from "react";
import { useLocale, useT } from "../CopyProvider";

/** "Your reviews" on the Desk (mockup B5): from 3 reviews, by month, each reportable once. Never who or which reading. */
export function DeskReviews() {
  const t = useT();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    fetch("/api/desk/reviews", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then((res) => (res.ok ? (res.json() as Promise<Data>) : Promise.reject(new Error(String(res.status)))))
      .then(setData, () => setFailed(true));
  useEffect(() => {
    void load();
  }, []);

  return (
    <section aria-labelledby="dr-h" className="panel flex flex-col gap-3 p-5">
      <h2 id="dr-h" className="m-0 font-display text-2xl font-medium">
        {t("app.reviews.desk_title")}
      </h2>
      <p className="m-0 text-xs text-muted">{t("app.reviews.desk_note")}</p>
      {failed ? (
        <p role="alert" className="m-0 text-sm text-error">
          {t("app.common.went_wrong")}
        </p>
      ) : !data ? null : data.average === null ? (
        <p className="m-0 text-sm text-haze">{t("app.reviews.desk_few")}</p>
      ) : (
        <>
          <p className="m-0 text-sm text-haze">{t("app.reviews.summary", { average: data.average.toFixed(1), count: String(data.count) })}</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {data.items.map((i) => (
              <Item key={i.ref} item={i} onReported={load} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Item({ item, onReported }: { item: Data["items"][number]; onReported: () => Promise<unknown> }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function send() {
    setBusy(true);
    setFailed(false);
    const res = await postJson(`/api/desk/reviews/${encodeURIComponent(item.ref)}/report`, { note: note.trim() });
    setBusy(false);
    if (!res.ok && res.status !== 409) return setFailed(true);
    await onReported();
  }
  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-accent/15 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-accent" aria-label={t("app.reviews.star", { n: String(item.stars) })}>
          {"★".repeat(item.stars)}
          <span className="text-accent/30">{"★".repeat(5 - item.stars)}</span>
        </span>
        <span className="text-xs text-muted">{formatMonth(item.month, locale)}</span>
      </div>
      {item.comment ? <p className="m-0 text-sm leading-relaxed">{item.comment}</p> : null}
      {item.reported ? (
        <p role="status" className="m-0 text-xs text-haze">
          {t("app.reviews.reported")}
        </p>
      ) : open ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => (e.preventDefault(), void send())}>
          <label className="flex flex-col gap-1.5 text-sm text-haze">
            {t("app.reviews.report_label")}
            <textarea className="input min-h-16 resize-none" maxLength={180} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {failed ? (
            <p role="alert" className="m-0 text-sm text-error">
              {t("app.common.went_wrong")}
            </p>
          ) : null}
          <div className="actions">
            <button type="submit" className="btn-ghost" disabled={busy || !note.trim()} aria-busy={busy || undefined}>
              {t("app.reviews.report_send")}
            </button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
            {t("app.reviews.report")}
          </button>
        </div>
      )}
    </li>
  );
}
