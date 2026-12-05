"use client";

import { formatDate } from "@astro/copy/dates";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { postJson } from "@/lib/client";
import type { ReviewFilter, ReviewRow } from "@/lib/reviews";

const FILTERS: { value: ReviewFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "reported", label: "Reported" },
  { value: "removed", label: "Removed" }
];

export function ReviewsClient({ reviews: initial, commentsOn: initialOn, canSwitch }: { reviews: ReviewRow[]; commentsOn: boolean; canSwitch: boolean }) {
  const [reviews, setReviews] = useState(initial);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [on, setOn] = useState(initialOn);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = reviews.filter((r) => (filter === "reported" ? r.reportedAt : filter === "removed" ? r.commentStatus === "removed" : true));

  async function moderate(r: ReviewRow, show: boolean) {
    setBusy(r.id);
    setError(null);
    const res = await postJson("/api/reviews/comment", { id: r.id, shown: show });
    setBusy(null);
    if (!res.ok) return setError("Something went wrong. Try again.");
    setReviews((list) => list.map((x) => (x.id === r.id ? { ...x, commentStatus: show ? "shown" : "removed" } : x)));
  }
  async function switchComments() {
    setBusy("switch");
    setError(null);
    const res = await postJson("/api/settings", { values: { review_comments_on: !on } });
    setBusy(null);
    if (!res.ok) return setError("Something went wrong. Try again.");
    setOn((v) => !v);
  }

  return (
    <div className="flex max-w-[1080px] flex-col gap-4">
      <section className="panel flex flex-col gap-2 p-5" aria-labelledby="comments-h">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h2 id="comments-h" className="m-0 text-base font-semibold">Show comments</h2>
          <button type="button" role="switch" aria-checked={on} aria-labelledby="comments-h" disabled={!canSwitch || busy === "switch"} onClick={() => void switchComments()} className={`relative h-6 w-11 flex-none rounded-full border transition-colors duration-150 motion-reduce:transition-none ${on ? "border-accent bg-accent" : "border-accent/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${on ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <p className="m-0 text-sm text-haze">{on ? "People can add a comment to their stars, and comments show in the app." : "New reviews are stars only, and every comment is hidden in the app until you turn this back on."}</p>
        {!canSwitch ? <p className="m-0 text-xs text-muted">Only the owner or an admin can change this.</p> : null}
      </section>
      <div role="tablist" aria-label="Show" className="flex gap-1 self-start rounded-full border border-accent/30 p-1">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)} className={`min-h-9 rounded-full px-4 text-sm ${filter === f.value ? "bg-accent font-semibold text-night" : "text-haze"}`}>
            {f.label}
            {f.value === "reported" ? ` (${reviews.filter((r) => r.reportedAt).length})` : ""}
          </button>
        ))}
      </div>
      <FormError message={error} />
      {shown.length === 0 ? <p className="m-0 text-muted">No reviews here.</p> : null}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((r) => (
          <li key={r.id} className={`panel flex flex-col gap-2 p-4 ${r.reportedAt ? "border-accent/60" : ""}`} aria-label={`Review of ${r.readerName ?? "a reader"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{r.readerName ?? "Reader"}</span>
              <span className="text-xs text-muted">{formatDate(r.createdAt)}</span>
            </div>
            <span className="text-accent" aria-label={`${r.stars} of 5 stars`}>
              {"★".repeat(r.stars)}
              <span className="text-accent/30">{"★".repeat(5 - r.stars)}</span>
            </span>
            {r.comment ? <p className={`m-0 text-sm leading-relaxed ${r.commentStatus === "removed" ? "text-muted line-through" : ""}`}>{r.comment}</p> : <p className="m-0 text-sm text-muted">Stars only</p>}
            {r.reportedAt ? (
              <p className="m-0 rounded-xl border border-accent/30 bg-accent/5 px-3 py-2 text-sm">
                <span className="font-semibold">Reported by the reader:</span> {r.reportNote}
              </p>
            ) : null}
            {r.comment ? (
              <div className="flex flex-wrap items-center gap-3">
                {r.commentStatus === "removed" ? <span className="text-xs text-muted">Comment removed</span> : null}
                <button type="button" className="btn" disabled={busy === r.id} onClick={() => void moderate(r, r.commentStatus === "removed")}>
                  {r.commentStatus === "removed" ? "Restore comment" : "Remove comment"}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
