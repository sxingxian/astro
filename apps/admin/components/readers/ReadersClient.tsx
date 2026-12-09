"use client";

import { useState } from "react";
import { FormError } from "../FormError";
import { postJson } from "@/lib/client";
import type { ReaderRow } from "@/lib/reader-admin";

const FOCUS: Record<string, string> = { love: "Love and relationships", career: "Career and work", growth: "Personal growth", family: "Family", spiritual: "Spiritual path", general: "General guidance" };
const ERRORS: Record<string, string> = { nothing_pending: "Nothing is waiting for approval now.", forbidden: "Only the owner can do this.", not_found: "That reader has no profile yet." };

/** Readers: profiles to approve (owner), checks locked or not, and what each holds now. */
export function ReadersClient({ readers: initial, canApprove, canZiwei = false }: { readers: ReaderRow[]; canApprove: boolean; canZiwei?: boolean }) {
  const [readers, setReaders] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const update = (id: string, f: (r: ReaderRow) => ReaderRow) => setReaders((list) => list.map((r) => (r.userId === id ? f(r) : r)));

  async function decide(r: ReaderRow, decision: "approve" | "send_back") {
    setBusy(r.userId);
    setError(null);
    const res = await postJson("/api/readers/approve", { readerId: r.userId, decision });
    setBusy(null);
    if (!res.ok) return setError(ERRORS[res.data.error ?? ""] ?? "Something went wrong. Try again.");
    update(r.userId, (x) =>
      decision === "approve" && x.pending
        ? { ...x, approved: true, displayName: x.pending.displayName ?? x.displayName, bio: x.pending.bio ?? x.bio, focus: x.pending.focus ?? x.focus, pending: null }
        : { ...x, pending: null }
    );
  }
  async function lock(r: ReaderRow) {
    setBusy(r.userId);
    setError(null);
    const res = await postJson("/api/readers/lock", { readerId: r.userId, locked: !r.checkLocked });
    setBusy(null);
    if (!res.ok) return setError(ERRORS[res.data.error ?? ""] ?? "Something went wrong. Try again.");
    update(r.userId, (x) => ({ ...x, checkLocked: !x.checkLocked }));
  }

  async function ziwei(r: ReaderRow, approve: boolean) {
    setBusy(r.userId);
    setError(null);
    const res = await postJson("/api/readers/ziwei", { readerId: r.userId, approve });
    setBusy(null);
    if (!res.ok) return setError(ERRORS[res.data.error ?? ""] ?? "Something went wrong. Try again.");
    update(r.userId, (x) => ({ ...x, ziwei: approve ? "approved" : "waiting" }));
  }

  const profile = (name: string | null, bio: string, focus: string[]) => (
    <span className="flex flex-col gap-1">
      <span className="font-semibold">{name ?? <span className="text-muted">No name yet</span>}</span>
      {bio ? <span className="text-sm text-haze">{bio}</span> : null}
      {focus.length ? <span className="text-xs text-muted">{focus.map((f) => FOCUS[f] ?? f).join(" · ")}</span> : null}
    </span>
  );
  return (
    <div className="flex max-w-[1080px] flex-col gap-4">
      <FormError message={error} />
      {readers.length === 0 ? <p className="text-muted">No readers yet. Offer the reader role from Team and roles.</p> : null}
      {readers.map((r) => (
        <section key={r.userId} className={`panel flex flex-col gap-3 p-5 ${r.pending ? "border-accent/60" : ""}`} aria-label={r.displayName ?? r.email}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted">{r.email}</span>
              {profile(r.displayName, r.bio, r.focus)}
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className={`rounded-full border px-2.5 py-0.5 ${r.approved ? "border-[#7CC4A4]/50 text-[#7CC4A4]" : "border-accent/40 text-accent"}`}>{r.approved ? "Approved" : "Not approved"}</span>
              <span className="rounded-full border border-accent/20 px-2.5 py-0.5 text-haze">{r.takingRequests ? "Taking requests" : "Not taking requests"}</span>
              {r.readsOracle ? <span className="rounded-full border border-gold/45 px-2.5 py-0.5 text-gold">Reads oracle cards</span> : null}
              {r.ziwei === "approved" ? <span className="rounded-full border border-[#7CC4A4]/50 px-2.5 py-0.5 text-[#7CC4A4]">Reads Zi Wei</span> : r.ziwei === "waiting" ? <span className="rounded-full border border-accent/40 px-2.5 py-0.5 text-accent">Zi Wei: waiting for approval</span> : null}
              <span className="rounded-full border border-accent/20 px-2.5 py-0.5 text-haze">Holding {r.holding} · Delivered {r.delivered}</span>
            </div>
          </div>
          {r.pending ? (
            <div className="flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4">
              <span className="text-sm font-semibold">Waiting for approval</span>
              {profile(r.pending.displayName ?? r.displayName, r.pending.bio ?? r.bio, r.pending.focus ?? r.focus)}
              {canApprove ? (
                <span className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary" disabled={busy === r.userId} onClick={() => void decide(r, "approve")}>Approve</button>
                  <button type="button" className="btn" disabled={busy === r.userId} onClick={() => void decide(r, "send_back")}>Send back</button>
                </span>
              ) : null}
            </div>
          ) : null}
          {r.ziwei !== "no" ? (
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 border-t border-accent/10 pt-3">
              <span className="text-sm">{r.ziwei === "approved" ? "Approved to read Zi Wei Dou Shu: Zi Wei requests can reach them." : "Asks to read Zi Wei Dou Shu. Approve only readers you trust with birth details and chart work."}</span>
              {canZiwei ? (
                <button type="button" className={r.ziwei === "approved" ? "btn" : "btn btn-primary"} disabled={busy === r.userId} onClick={() => void ziwei(r, r.ziwei !== "approved")}>
                  {r.ziwei === "approved" ? "Remove Zi Wei" : "Approve Zi Wei"}
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 border-t border-accent/10 pt-3">
            <span className="text-sm">{r.checkLocked ? "Replies are always checked with AI" : "Reader chooses whether to check with AI"}</span>
            {canApprove ? (
              <button type="button" className="btn" disabled={busy === r.userId} onClick={() => void lock(r)}>
                {r.checkLocked ? "Let them choose" : "Always check"}
              </button>
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}
