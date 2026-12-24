import type { AppKey } from "@astro/copy";
import { localTimeZone } from "@/lib/client";
import { needsSignIn, signInFor } from "@/lib/sign-in-next";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation, useMatches, useNavigate, useRouteError } from "react-router";
import { PreviewBar } from "@/components/PreviewBar";
import { Failed, Loading, Main, ProgressLine } from "./data";
import { prefetch, within } from "./prefetch";
import { nextData, screenData, type Visitor } from "./screens";
import { busy } from "./busy";
import { interceptLinks, setNavigator, verifyBack } from "./nav";
import Maintenance from "./routes/Maintenance";
import { ApiError } from "./api";
import { useSession, type SessionUser } from "./session";
import { AppShell, type ShellTab } from "./shell/AppShell";
import { isStaleChunk, reloadOnce } from "./stale";
import { Whole } from "./Whole";

// Each screen is its own file, loaded when first opened; the draw screens bring the animation library with them.
const Account = lazy(() => import("./routes/Account"));
const Ask = lazy(() => import("./routes/Ask"));
const AskReading = lazy(() => import("./routes/AskReading"));
const AskPick = lazy(() => import("./routes/AskPick"));
const CheckIn = lazy(() => import("./routes/CheckIn"));
const DrawOne = lazy(() => import("./routes/DrawOne"));
const DrawThree = lazy(() => import("./routes/DrawThree"));
const DrawOracle = lazy(() => import("./routes/DrawOracle"));
const DrawSpread = lazy(() => import("./routes/DrawSpread"));
const Chart = lazy(() => import("./routes/Chart"));
const Numbers = lazy(() => import("./routes/Numbers"));
const NumbersDate = lazy(() => import("./routes/NumbersDate"));
const NumbersHistory = lazy(() => import("./routes/NumbersHistory"));
const ZiweiAsk = lazy(() => import("./routes/ZiweiAsk"));
const ZiweiYear = lazy(() => import("./routes/ZiweiYear"));
const ZiweiPerson = lazy(() => import("./routes/ZiweiPerson"));
const ZiweiReading = lazy(() => import("./routes/ZiweiReading"));
const ZiweiEntry = lazy(() => import("./routes/ZiweiEntry"));
const Journal = lazy(() => import("./routes/Journal"));
const Legal = lazy(() => import("./routes/Legal"));
const PromisePage = lazy(() => import("./routes/Promise"));
const HowWeRead = lazy(() => import("./routes/HowWeRead"));
const Patterns = lazy(() => import("./routes/Patterns"));
const Reading = lazy(() => import("./routes/Reading"));
const Today = lazy(() => import("./routes/Today"));
const Verify = lazy(() => import("./routes/Verify"));
const Desk = lazy(() => import("./routes/Desk"));
const DeskWrite = lazy(() => import("./routes/DeskWrite"));
const DeskPick = lazy(() => import("./routes/DeskPick"));
const DeskEarnings = lazy(() => import("./routes/DeskEarnings"));
const DeskProfile = lazy(() => import("./routes/DeskProfile"));
const Log = lazy(() => import("./routes/Log"));
const LogEntry = lazy(() => import("./routes/LogEntry"));
const OwnLog = lazy(() => import("./routes/OwnLog"));
const OwnDraw = lazy(() => import("./routes/OwnDraw"));
const OwnAsk = lazy(() => import("./routes/OwnAsk"));
const DrawSeason = lazy(() => import("./routes/DrawSeason"));
const Guidance = lazy(() => import("./routes/Guidance"));
const SeasonReading = lazy(() => import("./routes/SeasonReading"));
const Invite = lazy(() => import("./routes/Invite"));
const TgZiwei = lazy(() => import("./routes/TgZiwei"));
const TgNumbers = lazy(() => import("./routes/TgNumbers"));
const Offer = lazy(() => import("./routes/Offer"));
const SignInPage = lazy(() => import("./routes/Auth").then((m) => ({ default: m.SignInPage })));
const SignUpPage = lazy(() => import("./routes/Auth").then((m) => ({ default: m.SignUpPage })));
const ForgotPage = lazy(() => import("./routes/Auth").then((m) => ({ default: m.ForgotPage })));
const ResetPage = lazy(() => import("./routes/Auth").then((m) => ({ default: m.ResetPage })));
const TwoStepPage = lazy(() => import("./routes/Auth").then((m) => ({ default: m.TwoStepPage })));

/**
 * What the frame needs to know about a screen: which tab it belongs to, and for deeper screens where back goes
 * (when there's no earlier screen in the app to return to) and the name shown in the phone top bar.
 */
interface Screen {
  tab?: ShellTab | ((user: SessionUser | null) => ShellTab);
  back?: (params: Record<string, string | undefined>, search: string) => string;
  title?: AppKey;
  /** Reading screens (liquid glass, owner 6 Dec): on phones the screen draws its own glass top bar and there are no tabs. */
  immersive?: boolean;
}

/** The screen's frame. Opening a screen keeps it in place, so the menu, tabs and top bar never disappear. */
function ShellLayout() {
  const { t, user } = useSession();
  const { pathname, search } = useLocation();
  const matches = useMatches();
  const match = matches[matches.length - 1];
  const screen = (match?.handle ?? {}) as Screen;
  const tab = typeof screen.tab === "function" ? screen.tab(user) : screen.tab;
  // Opened directly while signed out: straight to sign-in, before the screen asks for data it can't have.
  if (!user && needsSignIn(pathname)) return <Navigate to={signInFor(`${pathname}${search}`)} replace />;
  return (
    <AppShell current={tab} back={screen.back?.(match?.params ?? {}, search)} title={screen.title ? t(screen.title) : undefined} immersive={screen.immersive}>
      <Main>
        <Suspense fallback={<Loading />}>
          <Whole key={pathname}>
            <Outlet />
          </Whole>
        </Suspense>
      </Main>
    </AppShell>
  );
}

/** Screens without the app frame: sign-in and its friends, and the maintenance notice. */
function BareLayout() {
  return (
    <Main>
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </Main>
  );
}

/** Asks for everything a screen shows, all at once, before it opens: its parts then arrive together. */
const readAhead = (to: string, who: Visitor) =>
  Promise.allSettled(
    screenData(to, who).map(async (path) => {
      const next = nextData(path, await prefetch(path));
      if (next) await prefetch(next);
    })
  );

/** The longest a tap waits, with the old screen up, before switching to the next screen's placeholder. */
const HOLD_MS = 600;

/** Around every screen: skip link, progress line, preview bar, maintenance gate, in-app links, focus and scroll. */
function Frame() {
  const { t, preview, maintenance, user } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const who = useMemo<Visitor>(() => ({ signedIn: Boolean(user), locale: t.locale ?? "en", timeZone: user?.timeZone ?? localTimeZone() }), [user, t.locale]);
  const paused = maintenance.on && location.pathname !== "/maintenance";
  // The first screen: its data is asked for while its code downloads.
  useState(() => void (paused || (!user && needsSignIn(location.pathname)) || readAhead(`${location.pathname}${location.search}`, who)));
  // A move counts as loading until the new screen is on screen: React keeps the old one up while the next one's
  // code downloads, and the progress line shows that wait.
  const moving = useRef<(() => void) | null>(null);
  useEffect(() => {
    moving.current?.();
    moving.current = null;
  }, [location.key]);
  useEffect(() => {
    // Moving keeps the current screen up (loading line on) until the next screen's data is in, for up to HOLD_MS; then
    // the new screen appears whole. Slower loads switch over and show its placeholder. The last tap wins.
    let seq = 0;
    setNavigator((to, { replace }) => {
      // Signed out and heading for a signed-in screen: go to sign-in now, without asking for data first.
      if (!user && needsSignIn(to.split(/[?#]/)[0] ?? to)) return void navigate(signInFor(to), { replace });
      moving.current?.();
      moving.current = busy.start();
      const id = ++seq;
      void within(readAhead(to, who), HOLD_MS).then(() => {
        if (id === seq) void navigate(to, { replace });
      });
    });
    const stop = interceptLinks(document);
    return () => {
      stop();
      setNavigator(null);
    };
  }, [navigate, user, who]);

  // After moving to another screen, screen readers and keyboards start at its content, as after a page load.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <>
      <a href="#main" className="skip-link">
        {t("app.layout.skip")}
      </a>
      <ProgressLine />
      {preview ? <PreviewBar /> : null}
      {paused ? (
        <Main>
          <Maintenance />
        </Main>
      ) : (
        <Outlet />
      )}
      <ScrollRestoration />
    </>
  );
}

/**
 * A screen that throws while opening. A screen file from before the latest deploy reloads the page once; anything
 * else shows the usual "Something went wrong" with Try again, never the error itself.
 */
function RouteError() {
  const error = useRouteError();
  const [failed, setFailed] = useState(() => !isStaleChunk(error));
  useEffect(() => {
    if (!failed && reloadOnce()) return;
    console.error(error);
    setFailed(true);
  }, [error, failed]);
  return <Main>{failed ? <Failed error={null} /> : <Loading />}</Main>;
}


export const router = createBrowserRouter([
  {
    element: <Frame />,
    errorElement: <RouteError />,
    children: [
      {
        element: <ShellLayout />,
        children: [
          { path: "/", element: <Navigate to="/today" replace /> },
          { path: "/today", element: <Today />, handle: { tab: "today" } satisfies Screen },
          { path: "/ask", element: <Ask />, handle: { tab: "ask" } satisfies Screen },
          { path: "/ask/:id", element: <AskReading />, handle: { tab: "ask", back: () => "/journal", title: "app.paid.meta" } satisfies Screen },
          { path: "/ask/:id/pick", element: <AskPick />, handle: { tab: "ask", back: () => "/today", title: "app.paid.meta", immersive: true } satisfies Screen },
          { path: "/draw/one", element: <DrawOne />, handle: { tab: "today", back: () => "/today", title: "app.draw.one_meta", immersive: true } satisfies Screen },
          { path: "/draw/three", element: <DrawThree />, handle: { tab: "today", back: () => "/today", title: "app.draw.three_meta", immersive: true } satisfies Screen },
          { path: "/draw/oracle-one", element: <DrawOracle />, handle: { tab: "today", back: () => "/today", title: "app.oracle.one_meta", immersive: true } satisfies Screen },
          { path: "/draw/oracle-three", element: <DrawOracle />, handle: { tab: "today", back: () => "/today", title: "app.oracle.three_meta", immersive: true } satisfies Screen },
          { path: "/draw/spread/:spread", element: <DrawSpread />, handle: { tab: "today", back: () => "/today", title: "app.spreads.more_title", immersive: true } satisfies Screen },
          { path: "/guidance/:id", element: <Guidance />, handle: { tab: "today", back: () => "/today", title: "app.guidance.draw_meta", immersive: true } satisfies Screen },
          { path: "/reading/:id", element: <Reading />, handle: { tab: "today", back: () => "/today", title: "app.reading.meta", immersive: true } satisfies Screen },
          { path: "/reading/:id/verify", element: <Verify />, handle: { tab: (u) => (u ? "journal" : "today"), back: (p, s) => verifyBack(p.id ?? "", s), title: "app.verify.meta" } satisfies Screen },
          { path: "/chart", element: <Chart />, handle: { tab: "chart" } satisfies Screen },
          { path: "/numbers", element: <Numbers />, handle: { tab: "numbers" } satisfies Screen },
          { path: "/numbers/date", element: <NumbersDate />, handle: { tab: "numbers", back: () => "/numbers", title: "app.numbers.date_title" } satisfies Screen },
          { path: "/numbers/history", element: <NumbersHistory />, handle: { tab: "numbers", back: () => "/numbers", title: "app.numbers.history_title" } satisfies Screen },
          { path: "/chart/people/new", element: <ZiweiPerson />, handle: { tab: "chart", back: () => "/chart", title: "app.chart.people_new_title" } satisfies Screen },
          { path: "/chart/people/:id", element: <ZiweiPerson />, handle: { tab: "chart", back: () => "/chart", title: "app.chart.people_meta" } satisfies Screen },
          { path: "/chart/year", element: <ZiweiYear />, handle: { tab: "chart", back: () => "/chart", title: "app.chart.year_meta" } satisfies Screen },
          { path: "/chart/ask", element: <ZiweiAsk />, handle: { tab: "chart", back: () => "/chart", title: "app.chart.ask_meta" } satisfies Screen },
          { path: "/chart/reading/:id", element: <ZiweiReading />, handle: { tab: "chart", back: () => "/chart", title: "app.chart.reading_meta" } satisfies Screen },
          { path: "/journal", element: <Journal />, handle: { tab: "journal" } satisfies Screen },
          { path: "/journal/ziwei/:id", element: <ZiweiEntry />, handle: { tab: "journal", back: () => "/journal", title: "app.chart.entry_meta" } satisfies Screen },
          { path: "/journal/patterns", element: <Patterns />, handle: { tab: "patterns" } satisfies Screen },
          { path: "/own/new", element: <OwnLog />, handle: { tab: "journal", back: () => "/journal", title: "app.own.log_meta" } satisfies Screen },
          { path: "/own/:id", element: <OwnDraw />, handle: { tab: "journal", back: () => "/journal", title: "app.journal.title" } satisfies Screen },
          { path: "/own/:id/ask", element: <OwnAsk />, handle: { tab: "journal", back: (p) => `/own/${encodeURIComponent(p.id ?? "")}`, title: "app.journal.ai_reading" } satisfies Screen },
          { path: "/season/draw/:key", element: <DrawSeason />, handle: { tab: "today", back: () => "/today", title: "app.season.meta", immersive: true } satisfies Screen },
          { path: "/season/:id", element: <SeasonReading />, handle: { tab: "journal", back: () => "/journal", title: "app.season.meta", immersive: true } satisfies Screen },
          { path: "/season/:id/ask", element: <OwnAsk />, handle: { tab: "journal", back: (p) => `/season/${encodeURIComponent(p.id ?? "")}`, title: "app.journal.ai_reading" } satisfies Screen },
          { path: "/account", element: <Account />, handle: { tab: "account" } satisfies Screen },
          { path: "/check-in/:id", element: <CheckIn />, handle: { tab: "today", back: () => "/today", title: "app.check_in.meta" } satisfies Screen },
          { path: "/how-we-read", element: <HowWeRead />, handle: { back: () => "/today", title: "app.how.meta" } satisfies Screen },
          { path: "/promise", element: <PromisePage />, handle: { back: () => "/account", title: "app.promise.meta" } satisfies Screen },
          { path: "/terms", element: <Legal page="terms" />, handle: { back: () => "/today", title: "app.legal.terms_meta" } satisfies Screen },
          { path: "/privacy", element: <Legal page="privacy" />, handle: { back: () => "/today", title: "app.legal.privacy_meta" } satisfies Screen },
          { path: "/reader-guidelines", element: <Legal page="guidelines" />, handle: { back: () => "/today", title: "app.legal.guidelines_meta" } satisfies Screen },
          { path: "/desk", element: <Desk />, handle: { tab: "desk" } satisfies Screen },
          { path: "/desk/log", element: <Log />, handle: { tab: "desk", back: () => "/desk", title: "app.log.meta" } satisfies Screen },
          { path: "/desk/log/new", element: <LogEntry />, handle: { tab: "desk", back: () => "/desk/log", title: "app.log.new_title" } satisfies Screen },
          { path: "/desk/log/:id", element: <LogEntry />, handle: { tab: "desk", back: () => "/desk/log", title: "app.log.edit_title" } satisfies Screen },
          { path: "/desk/earnings", element: <DeskEarnings />, handle: { tab: "desk", back: () => "/desk", title: "app.desk.earnings_meta" } satisfies Screen },
          { path: "/desk/profile", element: <DeskProfile />, handle: { tab: "desk", back: () => "/desk", title: "app.desk.profile_meta" } satisfies Screen },
          { path: "/desk/:id", element: <DeskWrite />, handle: { tab: "desk", back: () => "/desk", title: "app.desk.write_meta" } satisfies Screen },
          { path: "/desk/:id/pick", element: <DeskPick />, handle: { tab: "desk", back: (p) => `/desk/${encodeURIComponent(p.id ?? "")}`, title: "app.desk.write_meta", immersive: true } satisfies Screen },
          { path: "/invite", element: <Invite /> },
          { path: "/offer", element: <Offer /> },
          { path: "*", element: <Failed error={new ApiError(404, "not_found")} /> }
        ]
      },
      {
        element: <BareLayout />,
        children: [
          { path: "/maintenance", element: <Maintenance /> },
          { path: "/sign-in", element: <SignInPage /> },
          { path: "/sign-up", element: <SignUpPage /> },
          { path: "/forgot-password", element: <ForgotPage /> },
          { path: "/reset-password", element: <ResetPage /> },
          { path: "/two-step", element: <TwoStepPage /> },
          // Inside Telegram (a Metadosi bot's Mini App): no app frame, Telegram has its own.
          { path: "/tg/ziwei", element: <TgZiwei /> },
          { path: "/tg/numbers", element: <TgNumbers /> }
        ]
      }
    ]
  }
]);
