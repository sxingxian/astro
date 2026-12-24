import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ApiError, api } from "./api";
import { signInFor } from "@/lib/sign-in-next";
import { busy } from "./busy";
import { go } from "./nav";
import { joinInflight, lastSeen, remember, takeReady } from "./prefetch";
import { useSession } from "./session";
import { useHold } from "./Whole";

type State<T> = { data: T; error: null } | { data: null; error: ApiError | null };

const REFRESH = "astro:refresh";
/**
 * Reads the open screen's data again in place, keeping what is on screen (a message, a ticked box) meanwhile: what
 * router.refresh() did in the Next.js app, e.g. after the reader guidelines change mid-accept.
 */
export const refreshData = () => window.dispatchEvent(new Event(REFRESH));

/**
 * A screen's data from the data Worker. While a new path loads, what was there stays on screen (a filter change
 * doesn't blank the list). Signed out → sign-in; paused → the maintenance notice.
 */
export function useData<T>(path: string | null): State<T> {
  // Data read before moving here (see prefetch.ts) shows at once, so the screen never opens blank.
  const seeded = useRef<string | null>(null);
  /** The address whose answer is on screen. */
  const shown = useRef<string | null>(null);
  const [state, setState] = useState<State<T>>(() => {
    const data = path ? takeReady<T>(path) : undefined;
    if (data === undefined) return { data: null, error: null };
    seeded.current = shown.current = path;
    remember(path!, data);
    return { data, error: null };
  });
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((n) => n + 1);
    window.addEventListener(REFRESH, again);
    return () => window.removeEventListener(REFRESH, again);
  }, []);
  const lastRound = useRef(round);
  useEffect(() => {
    if (!path) return;
    const show = (data: T, fresh = true) => {
      shown.current = path;
      if (fresh) remember(path, data);
      setState({ data, error: null });
    };
    const refreshing = lastRound.current !== round;
    lastRound.current = round;
    if (!refreshing) {
      if (seeded.current === path) return void (seeded.current = null);
      const early = takeReady<T>(path);
      if (early !== undefined) return void show(early);
    }
    let live = true;
    const read = (!refreshing && joinInflight<T>(path)) || api<T>(path);
    // A slow connection: what this screen last showed stands in until the answer is here.
    const kept = shown.current === path ? undefined : lastSeen<T>(path);
    const slow = kept === undefined ? undefined : setTimeout(() => show(kept, false), 300);
    busy.track(read).finally(() => clearTimeout(slow)).then(
      (data) => live && show(data),
      (e: unknown) => {
        if (!live) return;
        const err = e instanceof ApiError ? e : new ApiError(0, "network");
        // Leaving: keep the placeholder up rather than flash an error on the way out.
        if (err.status === 401) return go(signInFor(`${window.location.pathname}${window.location.search}`), { replace: true });
        if (err.status === 503) return go("/maintenance", { replace: true });
        // No connection, but the screen has something to show: it stays.
        if (err.status === 0 && shown.current === path) return;
        shown.current = null;
        setState({ data: null, error: err });
      }
    );
    return () => {
      live = false;
      clearTimeout(slow);
    };
  }, [path, round]);
  useHold(path !== null && !state.data && !state.error);
  return state;
}

/**
 * A main part of a screen that isn't here yet. The whole screen waits for it behind one placeholder (see Whole);
 * only outside a screen's frame does it draw the placeholder itself.
 */
export function Loading() {
  return useHold(true, "main") ? null : <Placeholder />;
}

/** When "Loading" was last on screen: the next one, in the same wait, carries straight on from it. */
let lastShown = -Infinity;

/**
 * While a screen loads, the same on every screen: the night sky and the world, the line at the top and, if it takes a
 * while, a quiet "Loading" (read aloud from the start). After 6 seconds it offers Try again: a reload, because a new
 * connection is what ends a frozen one. Moving between screens usually skips this: the old screen stays up until the
 * new one is in.
 */
function Placeholder() {
  const { t } = useSession();
  const [slow, setSlow] = useState(() => performance.now() - lastShown < 100);
  useEffect(() => busy.start(), []);
  useEffect(() => {
    if (slow) return () => void (lastShown = performance.now());
    const id = setTimeout(() => setSlow(true), 600);
    return () => clearTimeout(id);
  }, [slow]);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setStuck(true), 6000);
    return () => clearTimeout(id);
  }, []);
  return (
    <div data-page aria-busy="true" className="flex flex-col items-center gap-5 pt-[24vh] text-center">
      <p role="status" className={slow ? "m-0 max-w-[30ch] text-[15px] leading-relaxed text-haze" : "sr-only"}>{t(stuck ? "app.layout.slow" : "app.layout.loading")}</p>
      {stuck ? <button type="button" className="btn-ghost" onClick={() => window.location.reload()}>{t("app.errors.retry")}</button> : null}
    </div>
  );
}

/** A thin line at the very top while any screen is loading. */
export function ProgressLine() {
  const on = useSyncExternalStore(busy.subscribe, busy.get, () => false);
  return <div aria-hidden="true" className={`progress-line ${on ? "is-on" : ""}`} />;
}

/** A screen that couldn't load: not found, or something went wrong (with a retry). */
export function Failed({ error }: { error: ApiError | null }) {
  const { t } = useSession();
  const missing = error?.status === 404;
  return (
    <div data-page className="flex flex-col gap-4">
      <h1 className="m-0 font-display text-4xl font-light">{missing ? t("app.errors.not_found_title") : t("app.errors.generic_title")}</h1>
      <p className="m-0 text-haze">{missing ? t("app.errors.not_found_body") : t("app.errors.generic_body")}</p>
      <a className="btn-primary min-h-12 px-6 max-lg:w-full lg:self-start" href={missing ? "/today" : ""} onClick={missing ? undefined : (e) => (e.preventDefault(), window.location.reload())}>
        {missing ? t("app.errors.back_today") : t("app.errors.retry")}
      </a>
    </div>
  );
}

export const Main = ({ children }: { children: ReactNode }) => (
  <main id="main" tabIndex={-1} className="outline-none">
    {children}
  </main>
);
