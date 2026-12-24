import { DeskReviews } from "@/components/reviews/DeskReviews";
import type { Doc } from "@astro/copy";
import type { DeskLists, MineItem, OfferedItem, QueueItem } from "@astro/app-core/paid/reader/desk";
import type { DeskReviews as DeskReviewsData } from "@astro/app-core/reviews";
import type { DeskProfile, DeskSwitches } from "@astro/app-core/paid/reader/profile";
import { formatMoney } from "@astro/app-core/paid/money";
import { postJson } from "@/lib/client";
import { useEffect, useRef, useState } from "react";
import { DocView } from "@/components/DocView";
import { GuidelinesAgree } from "@/components/GuidelinesAgree";
import { GuidelinesBox } from "@/components/GuidelinesBox";
import { Failed, Loading, refreshData, useData } from "../data";
import { go } from "../nav";
import { useSession, useTitle } from "../session";

export interface DeskData {
  accepted: boolean;
  guidelinesVersion: number;
  guidelines: { doc: Doc; version: number } | null;
  profile: DeskProfile | null;
  switches: DeskSwitches | null;
  lists: DeskLists | null;
  monthTotal: { currency: string; amount: number }[];
}

type T = ReturnType<typeof useSession>["t"];

/** "10 h" or "40 min" until a moment; "0 min" once it's passed. */
export function timeLeft(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const ms = Math.max(0, new Date(iso).getTime() - now);
  return ms >= 3_600_000 ? `${Math.floor(ms / 3_600_000)} h` : `${Math.ceil(ms / 60_000)} min`;
}
/** A request's spread as the Desk names it; an Oracle reading's own names (spec 2026-12-20 §7). */
export const spreadOf = (t: T, s: "one" | "three", oracle = false) => t(oracle ? (s === "one" ? "app.oracle.one_title" : "app.oracle.three_title") : s === "one" ? "app.desk.spread_one" : "app.desk.spread_three");
const money = (m: { currency: string; amount: number }) => formatMoney(m.amount, m.currency as "sgd" | "usd");

/** The reader's Desk (mockup R4): switches, requests offered to them, the open queue, what they hold, and My log. */
function Reviews() {
  const { data, error } = useData<DeskReviewsData>("/api/desk/reviews");
  return <DeskReviews data={data} failed={error !== null} onReported={refreshData} />;
}

export default function DeskPage() {
  const { t, user, reload } = useSession();
  useTitle(t("app.desk.meta"));
  const { data, error } = useData<DeskData>("/api/desk");
  // Just became a reader (an offer accepted in this visit): show the Desk tab without a page load. Once only: the
  // session may still say "not a reader" for up to 5 minutes when the role was given elsewhere.
  const reloaded = useRef(false);
  useEffect(() => {
    if (!data || !user || user.reader || reloaded.current) return;
    reloaded.current = true;
    void reload();
  }, [data, user, reload]);
  // Not a reader (or no longer one): Today, as before.
  useEffect(() => {
    if (error?.status === 404) go("/today", { replace: true });
  }, [error]);
  if (error?.status === 404) return <Loading />;
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;

  const approved = Boolean(data.profile?.approved);
  return (
    <div data-page className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="eyebrow">{t("app.desk.eyebrow")}</p>
        <h1 className="m-0 font-display text-4xl font-light leading-tight lg:text-5xl">{t("app.desk.title")}</h1>
        {data.accepted ? (
          <p className="m-0 flex flex-wrap gap-x-2 text-sm text-haze">
            <span>{data.monthTotal.length ? t("app.desk.month_total", { amount: data.monthTotal.map(money).join(" + ") }) : t("app.desk.month_none")}</span>
            {/* Desktop: these two sit in the right column, under My log. */}
            <span aria-hidden="true" className="lg:hidden">·</span>
            <a href="/desk/earnings" className="lg:hidden">{t("app.desk.earnings_link")}</a>
            <span aria-hidden="true" className="lg:hidden">·</span>
            <a href="/desk/profile" className="lg:hidden">{t("app.desk.profile_link")}</a>
          </p>
        ) : null}
      </header>
      {data.guidelines ? (
        <section aria-labelledby="g-h" className="panel flex max-w-[720px] flex-col gap-4 p-5 lg:p-6">
          <h2 id="g-h" className="m-0 font-display text-2xl font-light">{t("app.desk.guidelines_title")}</h2>
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.guidelines_text")}</p>
          <GuidelinesBox label={t("app.legal.guidelines_meta")}>
            <DocView doc={data.guidelines.doc} />
          </GuidelinesBox>
          <GuidelinesAgree version={data.guidelines.version} />
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-6">
            {!approved || data.profile?.pending ? (
              <section aria-labelledby="pf-h" className="panel flex flex-col gap-3 p-5">
                <h2 id="pf-h" className="m-0 font-display text-2xl font-light">{t("app.desk.profile_needed_title")}</h2>
                <p className="m-0 text-sm leading-relaxed text-haze">{data.profile?.pending ? t("app.desk.profile_waiting") : t("app.desk.profile_needed_text")}</p>
                <div className="actions">
                  <a className="btn-ghost" href="/desk/profile">{t("app.desk.profile_link")}</a>
                </div>
              </section>
            ) : null}
            {approved && data.switches ? <Switches initial={data.switches} /> : null}
            {approved && data.lists ? <Lists lists={data.lists} /> : null}
            {approved ? <Reviews /> : null}
          </div>
          <div className="flex flex-col gap-6">
            <section aria-labelledby="log-h" className="panel flex flex-col gap-3 p-5 lg:p-6">
              <h2 id="log-h" className="m-0 font-display text-2xl font-light">{t("app.desk.log_title")}</h2>
              <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.log_text")}</p>
              <div className="actions mt-auto">
                <a className="btn-primary" href="/desk/log">{t("app.desk.log_open")}</a>
              </div>
            </section>
            {data.accepted ? (
              <nav aria-label={t("app.desk.title")} className="panel hidden flex-col px-5 py-1 lg:flex">
                {([["/desk/earnings", t("app.desk.earnings_link")], ["/desk/profile", t("app.desk.profile_link")]] as const).map(([href, label]) => (
                  <a key={href} href={href} className="flex min-h-14 items-center justify-between border-b border-accent/10 text-[15px] text-moon no-underline last:border-0">
                    {label}
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="text-muted" /></svg>
                  </a>
                ))}
              </nav>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Taking requests" and "Check my replies with AI". Saved at once; put back if saving fails. */
function Switches({ initial }: { initial: DeskSwitches }) {
  const { t } = useSession();
  const [s, setS] = useState(initial);
  const [failed, setFailed] = useState(false);
  async function save(next: DeskSwitches) {
    const before = s;
    setS(next);
    setFailed(false);
    const res = await postJson("/api/desk/switches", { takingRequests: next.takingRequests, checkDefault: next.checkDefault }, {}, "PUT");
    if (!res.ok) return setS(before), setFailed(true);
    refreshData();
  }
  const row = (id: string, label: string, note: string | null, on: boolean, disabled: boolean, flip: () => void) => (
    <div className="flex min-h-14 items-center justify-between gap-4 border-b border-accent/10 py-2 last:border-0">
      <span id={id} className="flex flex-col gap-0.5">
        <span className="text-sm">{label}</span>
        {note ? <span className="text-xs text-muted">{note}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && flip()}
        className={`relative h-7 w-12 flex-none rounded-full transition-colors ${on ? (disabled ? "bg-[#3A4E73]" : "bg-accent") : "bg-[#1D2640]"}`}
      >
        <span className={`absolute top-1 size-5 rounded-full bg-night transition-[left] ${on ? "left-6" : "left-1"}`} />
      </button>
    </div>
  );
  return (
    <section aria-label={t("app.desk.settings_label")} className="rounded-[14px] border border-accent/15 bg-ink px-4 py-1">
      {row("sw-taking", t("app.desk.taking"), s.takingRequests ? null : t("app.desk.taking_off_note"), s.takingRequests, false, () => void save({ ...s, takingRequests: !s.takingRequests }))}
      {row("sw-check", t("app.desk.check_default"), s.checkLocked ? t("app.desk.check_locked") : null, s.checkLocked || s.checkDefault, s.checkLocked, () => void save({ ...s, checkDefault: !s.checkDefault }))}
      {failed ? <p role="alert" className="m-0 py-2 text-sm text-error">{t("app.common.went_wrong")}</p> : null}
    </section>
  );
}

function Heading({ id, title, n }: { id: string; title: string; n: number }) {
  return (
    <h2 id={id} className="m-0 flex items-baseline justify-between text-base font-semibold">
      <span>{title}</span>
      <span className="text-sm font-normal text-muted">{n}</span>
    </h2>
  );
}

/** Offered to you, the open queue and my readings. A request someone else took first just refreshes the lists. */
function Lists({ lists }: { lists: DeskLists }) {
  const { t } = useSession();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  async function act(id: string, verb: "accept" | "pass" | "claim") {
    setBusy(`${verb}-${id}`);
    setNote(null);
    const res = await postJson(`/api/desk/${encodeURIComponent(id)}/${verb}`, {});
    setBusy(null);
    if (res.ok && verb !== "pass") return go(`/desk/${id}`);
    if (!res.ok) setNote(res.status === 409 ? t("app.desk.taken") : t("app.common.went_wrong"));
    refreshData();
  }
  const item = "panel flex flex-col gap-2.5 p-4";
  const title = (q: QueueItem) =>
    q.ziwei
      ? `${q.ziwei.number} · ${q.followUp ? t("app.desk.follow_up_item") : `紫微 · ${t(`app.chart.ask_name_${q.ziwei.scope}`)}`}`
      : `${q.firstName} · ${q.followUp ? t("app.desk.follow_up_item") : spreadOf(t, q.spread ?? "one", q.oracle)}${q.guidance && !q.followUp ? ` ${t("app.guidance.today_plus")}` : ""}`;
  return (
    <>
      {note ? (
        <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
          {note}
        </p>
      ) : null}
      {lists.offered.length ? (
        <section aria-labelledby="offered-h" className="flex flex-col gap-2.5">
          <Heading id="offered-h" title={t("app.desk.offered_title")} n={lists.offered.length} />
          {lists.offered.map((o: OfferedItem) => (
            <div key={o.id} className={`${item} border-accent`}>
              <div className="flex justify-between gap-3">
                <span className="font-semibold">{title(o)}</span>
                <span className="whitespace-nowrap text-sm font-semibold text-[#E8A87C]">{t("app.desk.accept_within", { time: timeLeft(o.offerUntil) })}</span>
              </div>
              <span className="text-sm text-haze">{t("app.desk.offered_note")}</span>
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" className="btn-primary" disabled={busy !== null} aria-busy={busy === `accept-${o.id}` || undefined} onClick={() => void act(o.id, "accept")}>
                  {t("app.desk.accept")}
                </button>
                <button type="button" className="btn-ghost" disabled={busy !== null} aria-busy={busy === `pass-${o.id}` || undefined} onClick={() => void act(o.id, "pass")}>
                  {t("app.desk.pass")}
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : null}
      <section aria-labelledby="queue-h" className="flex flex-col gap-2.5">
        <Heading id="queue-h" title={t("app.desk.queue_title")} n={lists.queue.length} />
        {lists.queue.length ? <span className="text-sm text-haze">{t("app.desk.queue_note")}</span> : <p className="m-0 text-sm text-muted">{t("app.desk.queue_empty")}</p>}
        {lists.queue.map((q) => (
          <div key={q.id} className={item}>
            <div className="flex justify-between gap-3">
              <span className="font-semibold">{title(q)}</span>
              <span className="whitespace-nowrap text-sm text-muted">{t("app.desk.due_in", { time: timeLeft(q.dueAt) })}</span>
            </div>
            <button type="button" className="btn-ghost" disabled={busy !== null} aria-busy={busy === `claim-${q.id}` || undefined} onClick={() => void act(q.id, "claim")}>
              {t("app.desk.claim")}
            </button>
          </div>
        ))}
      </section>
      <section aria-labelledby="mine-h" className="flex flex-col gap-2.5">
        <Heading id="mine-h" title={t("app.desk.mine_title")} n={lists.mine.length} />
        {lists.mine.length ? null : <p className="m-0 text-sm text-muted">{t("app.desk.mine_empty")}</p>}
        {lists.mine.map((m: MineItem) => (
          <a key={m.id} href={`/desk/${m.id}`} className={`${item} text-moon no-underline`}>
            <div className="flex justify-between gap-3">
              <span className="font-semibold">{title(m)}</span>
              <span className="whitespace-nowrap text-sm font-semibold text-[#E8A87C]">{t("app.desk.hold_ends", { time: timeLeft(m.holdUntil) })}</span>
            </div>
            <span className={`truncate text-sm ${m.flagged ? "text-[#E8A87C]" : "text-haze"}`}>
              {m.flagged ? t("app.desk.flagged_item") : m.status === "reader_picking" ? t("app.desk.picking_item") : m.status === "checking" ? t("app.desk.checking_item") : m.followUpQuestion ? `“${m.followUpQuestion}”` : m.question ? `“${m.question}”` : ""}
            </span>
          </a>
        ))}
      </section>
    </>
  );
}
