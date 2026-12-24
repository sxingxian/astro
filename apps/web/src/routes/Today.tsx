import { drawnNames, spreadLabel, todayDeck } from "../cards";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { nextLocalMidnight } from "@astro/draw";
import { CardBack, AstroMark } from "@astro/ui";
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
import { TodayHero } from "./TodayHero";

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
    <section aria-labelledby={`season-${season.key}`} className="panel flex flex-col gap-3 border-accent/50 p-5 lg:p-6">
      <span className="flex items-center gap-2">
        <span className="eyebrow">{t("app.season.eyebrow")}</span>
        {season.status === "open" ? <span className="rounded-full border border-accent/50 px-2 text-[11px] leading-5 text-accent">{t("app.season.new")}</span> : null}
      </span>
      <h2 id={`season-${season.key}`} className="m-0 font-display text-[28px] font-light leading-tight lg:text-[34px]">{seasonName(season.kind, t)}</h2>
      <p className="m-0 text-[15px] leading-relaxed text-haze">
        {seasonAbout(season.kind, t)} {t("app.season.open_until", { date: formatDate(season.closes, "UTC", t.locale) })}
      </p>
      <div className="actions">{action}</div>
    </section>
  );
}

// Data from GET /api/today. The opening is TodayHero (Horizon, owner 24 Dec); the rest follows as the page scrolls.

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
  const due = data.due.map((d) => ({ ...d, completedAt: new Date(d.completedAt) }));
  const zone = user?.timeZone ?? null;
  const footer = (
    <p className="m-0 text-xs text-muted">
      {t("app.today.disclaimer")} <a href="/terms">{t("app.today.terms")}</a> · <a href="/privacy">{t("app.today.privacy")}</a>
    </p>
  );

  const [heroOne, heroThree] = mode === "oracle" ? [data.oracleOne ?? null, data.oracleThree ?? null] : [one, three];
  const next = heroOne?.status === "complete" ? nextLocalMidnight(new Date(), heroOne.timeZone) : null;
  const note = heroOne?.status === "deleted" ? t("app.today.deleted")
    : next && heroOne ? t("app.today.drawn_note", { time: next.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: heroOne.timeZone }), day: weekdayOf(next, heroOne.timeZone, t.locale) })
    : user ? null : t("app.today.guest_note");

  return (
      <div data-page className="flex flex-col gap-5 lg:gap-6">
        <TodayHero
          t={t}
          mode={mode}
          one={heroOne}
          three={heroThree}
          member={Boolean(user)}
          greeting={<Greeting timeZone={zone} initial={localGreeting(zone ?? "UTC", new Date(), t.locale)} />}
          note={note}
          switcher={modes.length > 1 ? (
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
        />

        <div className={`flex flex-col gap-5 lg:gap-6 ${user ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start" : ""}`}>
          <div className="flex flex-col gap-4 lg:gap-6">
            {note ? <p className="hero-note-below m-0 text-sm leading-relaxed text-haze">{note}</p> : null}
            {guidanceOn ? <GuidanceChoice t={t} initial={guidance} onChange={setGuidanceNow} choices={["theme", "advice", "both"]} /> : null}
            {modes.length > 1 ? <p className="m-0 text-sm leading-relaxed text-haze">{t(`app.read.allow_${mode}`)}{zone ? ` ${t("app.today.resets", { zone })}` : ""}</p> : null}
            {deck === "astro_marseille" ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="leading-none"><DeckTag deck={deck} /></span>
                <a href="/account#deck" className="flex min-h-11 items-center text-sm">{t("app.deck.am.change")}</a>
              </div>
            ) : null}
            {user ? (
              data.paid ? (
              <section aria-labelledby="paid-h" className="panel flex flex-col gap-3 border-accent/45 p-5 lg:p-6">
                <span className="eyebrow">{t("app.today.paid_eyebrow", { spread: t(data.paid.spread === "one" ? "app.ask.spread_one" : "app.ask.spread_three") })}</span>
                <h2 id="paid-h" className="m-0 font-display text-2xl font-light leading-tight lg:text-[28px]">{data.paid.question ? `“${data.paid.question}”` : t("app.paid.general")}</h2>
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
              <section aria-labelledby="ask-h" className="panel relative flex flex-col gap-4 overflow-hidden border-accent/50 p-5 lg:flex-row lg:items-center lg:gap-8 lg:p-8">
                <div className="flex flex-1 flex-col gap-3">
                  <span className="eyebrow">{t("app.ask.eyebrow")}</span>
                  <h2 id="ask-h" className="m-0 font-display text-[28px] font-light leading-tight lg:text-[40px]">{t("app.ask.title")}</h2>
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

            {user && data.spreads && mode !== "oracle" ? <MoreSpreads t={t} today={data.spreads} /> : null}

            {due[0] ? (
              <a href={`/check-in/${due[0].sessionId}`} className="panel flex min-h-14 items-center justify-between gap-3 px-5 py-3 text-moon no-underline lg:hidden">
                <span>{due.length === 1 ? t("app.today.check_in_one") : t("app.today.check_in_many", { count: String(due.length) })}<span className="block text-sm text-muted">{t("app.today.check_in_sub")}</span></span>
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#C3D7FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </a>
            ) : null}
            {/* Desktop: these two links sit in the right column's More card. */}
            {user && data.addBirthday ? <a href="/account#birthday" className="self-start text-sm lg:hidden">{t("app.season.add_birthday")}</a> : null}
            {user ? <a href="/own/new" className="self-start text-sm lg:hidden">{t("app.today.log_own")}</a> : null}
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
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="#C3D7FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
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

