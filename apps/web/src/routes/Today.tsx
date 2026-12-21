import { drawnNames, spreadLabel, todayDeck } from "../cards";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { nextLocalMidnight } from "@astro/draw";
import { CardBack, AstroMark } from "@astro/ui";
import type { ReactNode } from "react";
import { Greeting } from "@/components/today/Greeting";
import { DeckTag } from "@/components/DeckTag";
import type { DrawDeckId } from "@astro/cards";
import type { DueCheckIn } from "@astro/app-core/check-ins";
import type { StartResult } from "@astro/app-core/draw/service";
import { localGreeting } from "@/lib/greeting";
import type { JournalItem } from "@astro/app-core/journal";
import type { SeasonCard as Season } from "@astro/app-core/seasons";
import { localTimeZone } from "@/lib/client";
import { seasonAbout, seasonName } from "@/lib/season";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle, type T } from "../session";
import { formatDate, weekdayOf } from "@astro/copy/dates";
import type { GuidanceChoice as GuidanceChoiceId } from "@astro/cards";
import { useState } from "react";
import { GuidanceChoice } from "../guidance/GuidanceChoice";
import { ReadModeSwitch, type ReadMode } from "../guidance/ReadMode";

interface TodayData {
  signedIn: boolean;
  one: StartResult | null;
  three: StartResult | null;
  due: (Omit<DueCheckIn, "completedAt"> & { completedAt: string })[];
  recent: JournalItem[];
  /** The oldest paid question still waiting for its cards or being written. */
  paid: { id: string; status: string; question: string; spread: "one" | "three"; kind?: "ai" | "reader" } | null;
  /** Seasonal spreads open today (Plan 5 Part 4b), and whether to invite the person to add their birthday. */
  seasons: Season[];
  addBirthday: boolean;
  /** The deck the person's next draw is shuffled from: Astro's for guests and while Astro Marseille isn't offered. */
  deck?: DrawDeckId;
  /** The guidance card choice (spec 2026-12-09 §6.1): offered while the owner's switch is on. */
  guidance?: { offered: boolean; choice: GuidanceChoiceId };
  /** The way to read (spec 2026-12-20 §4) and today's oracle readings. */
  read?: { mode: ReadMode; oracleOffered: boolean };
  oracleOne?: StartResult | null;
  oracleThree?: StartResult | null;
  /** Professional spreads (professional reader plan, Part 5): today's, members only. */
  spreads?: Record<"sao" | "mbs" | "paths", StartResult | null>;
}

/** More spreads (professional reader plan, Part 5, board 8): one of each a day, for members, in Tarot. */
function MoreSpreads({ t, today }: { t: T; today: Record<"sao" | "mbs" | "paths", StartResult | null> }) {
  return (
    <section aria-labelledby="spreads-h" data-testid="more-spreads" className="panel flex flex-col gap-1 p-5 lg:p-6">
      <h2 id="spreads-h" className="m-0 text-lg font-semibold">{t("app.spreads.more_title")}</h2>
      <p className="m-0 mb-2 text-sm text-haze">{t("app.spreads.more_sub")}</p>
      {(["sao", "mbs", "paths"] as const).map((s) => {
        const r = today[s];
        const action =
          r?.status === "complete" ? <a className="btn-ghost min-h-11 px-4 text-sm" href={`/reading/${r.sessionId}`}>{t("app.today.see_reading")}</a>
          : r?.status === "deleted" ? null
          : <a className="btn-ghost min-h-11 px-4 text-sm" href={`/draw/spread/${s}`} aria-label={`${t("app.spreads.draw")}: ${t(`app.spreads.${s}_title`)}`}>{r?.status === "picking" ? t("app.today.continue") : t("app.spreads.draw")}</a>;
        return (
          <div key={s} className="flex items-center justify-between gap-3 border-t border-accent/10 py-3 first-of-type:border-0">
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{t(`app.spreads.${s}_title`)}</span>
              <span className="text-sm text-muted">{t(`app.spreads.${s}_sub`)}</span>
            </div>
            {action}
          </div>
        );
      })}
    </section>
  );
}

/** A seasonal spread open today (mockup S1): above the daily draw until the season closes. */
function SeasonCard({ t, season, signedIn }: { t: T; season: Season; signedIn: boolean }) {
  const href = `/season/draw/${encodeURIComponent(season.key)}`;
  const action = !signedIn ? (
    <a className="btn-primary" href="/sign-up">{t("app.season.guest")}</a>
  ) : season.status === "complete" && season.sessionId ? (
    <a className="btn-ghost" href={`/season/${season.sessionId}`}>{t("app.season.see")}</a>
  ) : (
    <a className="btn-primary" href={href}>{t(season.status === "picking" ? "app.season.continue" : "app.season.draw")}</a>
  );
  return (
    <section aria-labelledby={`season-${season.key}`} className="panel flex flex-col gap-3 border-accent/50 bg-[linear-gradient(160deg,#18213B,#0E1424)] p-5 lg:p-6">
      <span className="flex items-center gap-2">
        <span className="eyebrow">{t("app.season.eyebrow")}</span>
        {season.status === "open" ? <span className="rounded-full border border-accent/50 px-2 text-[11px] leading-5 text-accent">{t("app.season.new")}</span> : null}
      </span>
      <h2 id={`season-${season.key}`} className="m-0 font-display text-[28px] font-medium leading-tight lg:text-[34px]">{seasonName(season.kind, t)}</h2>
      <p className="m-0 text-[15px] leading-relaxed text-haze">
        {seasonAbout(season.kind, t)} {t("app.season.open_until", { date: formatDate(season.closes, "UTC", t.locale) })}
      </p>
      <div className="actions">{action}</div>
    </section>
  );
}

// Ported from apps/app/app/today/page.tsx (same markup); data from GET /api/today.

/** Small card backs: one for Today's card, three for Three pairs (mockups D1 and phone Today); Astro Oracle's for oracle readings. */
function SpreadArt({ count, oracle = false }: { count: 1 | 3; oracle?: boolean }) {
  return (
    // One height for both arts on desktop, so the two cards' titles line up.
    <span aria-hidden="true" className="flex flex-none items-end gap-1.5 lg:h-[92px]">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`block overflow-hidden rounded-md [&_.card-back]:size-full ${count === 1 ? "h-[68px] w-[42px] lg:h-[92px] lg:w-14" : "h-[58px] w-[22px] lg:h-[60px] lg:w-[34px]"}`}>
          {oracle ? <span className="oracle-back block size-full" /> : <CardBack />}
        </span>
      ))}
    </span>
  );
}

function SpreadCard({ t, count, title, sub, today, start, locked, oracle }: { t: T; count: 1 | 3; title: string; sub: string; today: StartResult | null; start: { href: string; label: string }; locked?: { href: string; label: string }; oracle?: boolean }) {
  let action: ReactNode = <a className="btn-primary" href={start.href}>{start.label}</a>;
  let note: string | null = null;
  if (locked) action = <a className="btn-ghost" href={locked.href}>{locked.label}</a>;
  else if (today?.status === "deleted") action = <p className="m-0 text-sm leading-relaxed text-haze">{t("app.today.deleted")}</p>;
  else if (today?.status === "picking") action = <a className="btn-primary" href={start.href}>{t("app.today.continue")}</a>;
  else if (today?.status === "complete") {
    const next = nextLocalMidnight(new Date(), today.timeZone);
    note = t("app.today.drawn_note", {
      time: next.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: today.timeZone }),
      day: weekdayOf(next, today.timeZone, t.locale)
    });
    action = <a className="btn-ghost" href={`/reading/${today.sessionId}`}>{t("app.today.see_reading")}</a>;
  }
  return (
    <section className={`panel flex flex-col gap-4 p-5 lg:p-6 ${locked ? "border-dashed" : ""}`}>
      <div className="flex items-center gap-4 lg:flex-col lg:items-start">
        <SpreadArt count={count} oracle={oracle} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 font-display text-[26px] font-medium leading-tight lg:text-3xl">{title}</h2>
          <p className="m-0 text-sm text-haze">{sub}</p>
        </div>
      </div>
      {note ? <p className="m-0 text-sm leading-relaxed text-haze">{note}</p> : null}
      <div className="actions mt-auto">{action}</div>
    </section>
  );
}

export default function TodayPage() {
  const { t, user } = useSession();
  const [guidanceNow, setGuidanceNow] = useState<GuidanceChoiceId | null>(null);
  const [modeNow, setModeNow] = useState<ReadMode | null>(null);
  useTitle(t("app.today.meta"));
  // Guests send their time zone, so a season opens on their own day.
  const { data, error } = useData<TodayData>(user ? "/api/today" : `/api/today?tz=${encodeURIComponent(localTimeZone())}`);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const { one, three, recent } = data;
  // Today's card keeps the deck it was drawn from; the next draw's deck shows only before it starts.
  const deck = todayDeck(one, data.deck);
  // The three ways to read (spec 2026-12-20 §4): Tarot always; Tarot + Oracle and Oracle while the owner offers them.
  const modes: ReadMode[] = user ? ["tarot", ...(data.read?.oracleOffered ? ["oracle" as const] : []), ...(data.guidance?.offered ? ["both" as const] : [])] : ["tarot"];
  const mode: ReadMode = modeNow ?? data.read?.mode ?? "tarot";
  const stored = guidanceNow ?? data.guidance?.choice ?? "advice";
  const guidance: GuidanceChoiceId = stored === "none" ? "advice" : stored; // Tarot + Oracle always has a role
  const guidanceOn = Boolean(user && data.guidance?.offered && mode === "both");
  // "+ a guidance card" on the draws that will get one: only before they start, in Tarot + Oracle.
  const plus = (today: StartResult | null) => (guidanceOn && !today ? ` ${t(guidance === "both" ? "app.guidance.today_plus_both" : "app.guidance.today_plus")}` : "");
  const due = data.due.map((d) => ({ ...d, completedAt: new Date(d.completedAt) }));
  const zone = user?.timeZone ?? null;
  const footer = (
    <p className="m-0 text-xs text-muted">
      {t("app.today.disclaimer")} <a href="/terms">{t("app.today.terms")}</a> · <a href="/privacy">{t("app.today.privacy")}</a>
    </p>
  );

  return (
      <div data-page className="flex flex-col gap-5 lg:gap-6">

        <div className="flex flex-col gap-1 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
          <Greeting timeZone={zone} initial={localGreeting(zone ?? "UTC", new Date(), t.locale)} />
          {zone ? <p className="m-0 hidden text-sm text-muted lg:block">{t("app.today.resets", { zone })}</p> : null}
        </div>
        {user ? null : <p className="-mt-2 m-0 text-haze">{t("app.today.title")}</p>}

        <div className={`flex flex-col gap-5 lg:gap-6 ${user ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start" : ""}`}>
          <div className="flex flex-col gap-4 lg:gap-6">
            {user ? (
              data.paid ? (
              <section aria-labelledby="paid-h" className="panel flex flex-col gap-3 border-accent/45 bg-[linear-gradient(160deg,#18213B,#0E1424)] p-5 lg:p-6">
                <span className="eyebrow">{t("app.today.paid_eyebrow", { spread: t(data.paid.spread === "one" ? "app.ask.spread_one" : "app.ask.spread_three") })}</span>
                <h2 id="paid-h" className="m-0 font-display text-2xl font-medium leading-tight lg:text-[28px]">{data.paid.question ? `“${data.paid.question}”` : t("app.paid.general")}</h2>
                <p className="m-0 text-[15px] leading-relaxed text-haze">{data.paid.status === "picking" ? t("app.today.paid_picking") : data.paid.kind === "reader" ? t("app.today.paid_reader") : t("app.today.paid_writing")}</p>
                <div className="actions">
                  {data.paid.status === "picking" ? (
                    <a href={`/ask/${data.paid.id}/pick`} className="btn-primary">{t("app.today.paid_pick_button")}</a>
                  ) : (
                    <a href={`/ask/${data.paid.id}`} className="btn-ghost">{t("app.today.paid_progress")}</a>
                  )}
                </div>
              </section>
            ) : (
              <section aria-labelledby="ask-h" className="panel relative flex flex-col gap-4 overflow-hidden border-accent/50 bg-[radial-gradient(120%_120%_at_100%_0%,#16203A_0%,#0E1424_60%)] p-5 lg:flex-row lg:items-center lg:gap-8 lg:p-8">
                <div className="flex flex-1 flex-col gap-3">
                  <span className="eyebrow">{t("app.ask.eyebrow")}</span>
                  <h2 id="ask-h" className="m-0 font-display text-[28px] font-medium leading-tight lg:text-[40px]">{t("app.ask.title")}</h2>
                  <p className="m-0 hidden text-[15px] leading-relaxed text-haze lg:block">{t("app.today.ask_text")}</p>
                  <div className="actions">
                    <a href="/ask" className="btn-primary">{t("app.today.ask_button")}</a>
                  </div>
                </div>
                <span aria-hidden="true" className="relative hidden h-[180px] w-[190px] flex-none lg:block">
                  {[-14, -4, 12].map((r, i) => (
                    <span key={r} className="absolute top-2 block h-[150px] w-[96px] overflow-hidden rounded-[10px] [&_.card-back]:size-full" style={{ left: 20 + i * 34, transform: `rotate(${r}deg)` }}>
                      <CardBack />
                    </span>
                  ))}
                </span>
              </section>
            )
            ) : null}

            {(data.seasons ?? []).map((s) => <SeasonCard key={s.key} t={t} season={s} signedIn={Boolean(user)} />)}

            {deck === "astro_marseille" ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="leading-none"><DeckTag deck={deck} /></span>
                <a href="/account#deck" className="flex min-h-11 items-center text-sm">{t("app.deck.am.change")}</a>
              </div>
            ) : null}

            {modes.length > 1 ? (
              <ReadModeSwitch
                t={t}
                modes={modes}
                initial={mode}
                onChange={(m, role) => {
                  setModeNow(m);
                  if (role) setGuidanceNow(role);
                }}
              />
            ) : null}
            {guidanceOn ? <GuidanceChoice t={t} initial={guidance} onChange={setGuidanceNow} choices={["theme", "advice", "both"]} /> : null}

            {mode === "oracle" ? (
              <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-6" data-testid="oracle-draws">
                <SpreadCard t={t} count={1} oracle title={t("app.oracle.one_title")} sub={t("app.oracle.one_sub")} today={data.oracleOne ?? null} start={{ href: "/draw/oracle-one", label: t("app.oracle.one_button") }} />
                <SpreadCard t={t} count={3} oracle title={t("app.oracle.three_title")} sub={t("app.oracle.three_sub")} today={data.oracleThree ?? null} start={{ href: "/draw/oracle-three", label: t("app.oracle.three_button") }} />
              </div>
            ) : (
            <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-6">
              <SpreadCard t={t} count={1} title={t("app.today.one_title")} sub={t(deck === "astro_marseille" ? "app.deck.am.today_one_sub" : "app.today.one_sub") + plus(one)} today={one} start={{ href: "/draw/one", label: t("app.today.one_button") }} />
              <SpreadCard
                t={t}
                count={3}
                title={t("app.today.three_title")}
                sub={t("app.today.three_sub") + plus(three)}
                today={three}
                start={{ href: "/draw/three", label: t("app.today.three_button") }}
                locked={user ? undefined : { href: "/sign-up", label: t("app.today.three_locked") }}
              />
            </div>
            )}
            {modes.length > 1 ? <p className="m-0 text-sm leading-relaxed text-muted">{t(`app.read.allow_${mode}`)}</p> : null}
            {user && data.spreads && mode !== "oracle" ? <MoreSpreads t={t} today={data.spreads} /> : null}

            {due[0] ? (
              <a href={`/check-in/${due[0].sessionId}`} className="panel flex min-h-14 items-center justify-between gap-3 px-5 py-3 text-moon no-underline lg:hidden">
                <span>{due.length === 1 ? t("app.today.check_in_one") : t("app.today.check_in_many", { count: String(due.length) })}<span className="block text-sm text-muted">{t("app.today.check_in_sub")}</span></span>
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#8CB2FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </a>
            ) : null}
            {/* Desktop: these two links sit in the right column's More card. */}
            {user && data.addBirthday ? <a href="/account#birthday" className="self-start text-sm lg:hidden">{t("app.season.add_birthday")}</a> : null}
            {user ? <a href="/own/new" className="self-start text-sm lg:hidden">{t("app.today.log_own")}</a> : <p className="m-0 text-sm text-muted">{t("app.today.guest_note")}</p>}
          </div>

          {user ? (
            <aside className="hidden flex-col gap-6 lg:flex">
              <section aria-labelledby="wait-h" className="panel flex flex-col gap-1 p-6">
                <h2 id="wait-h" className="m-0 mb-2 text-base font-semibold">{t("app.today.waiting_title")}</h2>
                {due.length ? (
                  due.slice(0, 3).map((d) => (
                    <a key={d.sessionId} href={`/check-in/${d.sessionId}`} className="flex min-h-14 items-center justify-between gap-3 border-b border-accent/10 py-2 text-moon no-underline last:border-0">
                      <span className="text-sm">
                        {t("app.today.check_in_one")}
                        <span className="block text-xs text-muted">{t("app.today.check_in_item", { date: formatDate(d.completedAt, zone ?? "UTC", t.locale) })}</span>
                      </span>
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#8CB2FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </a>
                  ))
                ) : (
                  <p className="m-0 text-sm text-muted">{t("app.today.waiting_none")}</p>
                )}
              </section>
              <section aria-labelledby="recent-h" className="panel flex flex-col gap-1 p-6">
                <h2 id="recent-h" className="m-0 mb-2 text-base font-semibold">{t("app.today.recent_title")}</h2>
                {recent.length ? (
                  recent.map((r) => (
                    <a key={r.id} href={r.own ? `/own/${r.id}` : r.season ? `/season/${r.id}` : `/reading/${r.id}`} className="flex flex-col gap-0.5 border-b border-accent/10 py-3 text-moon no-underline">
                      <span className="text-sm">{drawnNames(r, t)}</span>
                      <span className="text-xs text-muted">{formatDate(r.localDay, "UTC", t.locale)} · {r.spread === "one" ? t("app.today.one_title") : r.spread === "three" ? t("app.today.three_title") : spreadLabel(r, t)}</span>
                    </a>
                  ))
                ) : (
                  <p className="m-0 text-sm text-muted">{t("app.today.recent_none")}</p>
                )}
                <a href="/journal" className="mt-3 text-sm">{t("app.today.open_journal")}</a>
              </section>
              <section aria-labelledby="more-h" className="panel flex flex-col p-6">
                <h2 id="more-h" className="m-0 mb-2 text-base font-semibold">{t("app.today.more_title")}</h2>
                {data.addBirthday ? <a href="/account#birthday" className="flex min-h-11 items-center border-b border-accent/10 text-sm">{t("app.season.add_birthday")}</a> : null}
                <a href="/own/new" className="flex min-h-11 items-center text-sm">{t("app.today.log_own")}</a>
              </section>
            </aside>
          ) : null}
        </div>
        {/* One footer: the disclaimer, the promise and the language, in a row on desktop. */}
        <footer className="flex flex-col gap-2 border-t border-nebula pt-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-6">
          {footer}
          <a href="/promise" className="flex min-h-11 items-center gap-1.5 self-start text-[13px] text-haze lg:self-auto">
            <AstroMark size={14} />
            {t("app.promise.link")}
          </a>
          <LanguageSwitch />
        </footer>
      </div>
  );
}

