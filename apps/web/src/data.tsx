import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation } from "react-router";
import { ApiError, api } from "./api";
import { signInFor } from "@/lib/sign-in-next";
import { busy } from "./busy";
import { go } from "./nav";
import { joinInflight, takeReady } from "./prefetch";
import { skeletonFor, type Skeleton } from "./screens";
import { useSession } from "./session";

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
  const [state, setState] = useState<State<T>>(() => {
    const data = path ? takeReady<T>(path) : undefined;
    if (data === undefined) return { data: null, error: null };
    seeded.current = path;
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
    const refreshing = lastRound.current !== round;
    lastRound.current = round;
    if (!refreshing) {
      if (seeded.current === path) return void (seeded.current = null);
      const early = takeReady<T>(path);
      if (early !== undefined) return void setState({ data: early, error: null });
    }
    let live = true;
    const read = (!refreshing && joinInflight<T>(path)) || api<T>(path);
    busy.track(read).then(
      (data) => live && setState({ data, error: null }),
      (e: unknown) => {
        if (!live) return;
        const err = e instanceof ApiError ? e : new ApiError(0, "network");
        // Leaving: keep the placeholder up rather than flash an error on the way out.
        if (err.status === 401) return go(signInFor(`${window.location.pathname}${window.location.search}`), { replace: true });
        if (err.status === 503) return go("/maintenance", { replace: true });
        setState({ data: null, error: err });
      }
    );
    return () => {
      live = false;
    };
  }, [path, round]);
  return state;
}

/** True once `ms` have passed, so quick loads never flash a placeholder. */
function useAfter(ms: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return on;
}

/** The placeholder's body, shaped like the screen it stands for (mockup S3). */
function Shape({ kind }: { kind: Skeleton }) {
  const card = <div className="skeleton h-44 rounded-[20px]" />;
  if (kind === "cards")
    return (
      <>
        {card}
        <div className="grid gap-5 lg:grid-cols-2">
          {card}
          {card}
        </div>
      </>
    );
  if (kind === "list")
    return (
      <div className="flex flex-col">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center justify-between gap-4 border-b border-accent/10 py-4">
            <div className="flex flex-col gap-2">
              <div className="skeleton h-4 w-56 max-w-[60vw]" />
              <div className="skeleton h-3 w-36" />
            </div>
            <div className="skeleton h-6 w-16 rounded-full" />
          </div>
        ))}
      </div>
    );
  if (kind === "reading")
    return (
      <>
        <div className="flex gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-40 w-24 rounded-[10px]" />
          ))}
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-11/12" />
            <div className="skeleton h-4 w-3/4" />
          </div>
        ))}
      </>
    );
  if (kind === "form")
    return (
      <div className="flex flex-col gap-5 rounded-[20px] border border-accent/15 p-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="skeleton h-3 w-28" />
            <div className="skeleton h-12 w-full rounded-xl" />
          </div>
        ))}
        <div className="skeleton h-12 w-40 rounded-full" />
      </div>
    );
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-5/6" />
        </div>
      ))}
    </>
  );
}

/**
 * While a screen's data loads: nothing for 150 ms, then a placeholder shaped like the screen. Screen readers hear
 * "Loading". Moving between screens usually skips this: the old screen stays up until the new one's data is in.
 */
export function Loading() {
  const { t } = useSession();
  const { pathname } = useLocation();
  const show = useAfter(150);
  return (
    <div data-page className="flex flex-col gap-5" aria-busy="true">
      <span className="sr-only" role="status">{t("app.layout.loading")}</span>
      {show ? (
        <div data-skeleton={skeletonFor(pathname)} className="flex flex-col gap-5">
          <div className="flex flex-col gap-3">
            <div className="skeleton h-3 w-36" />
            <div className="skeleton h-10 w-64 max-w-full" />
          </div>
          <Shape kind={skeletonFor(pathname)} />
        </div>
      ) : null}
    </div>
  );
}

/** While a screen's own code downloads (first visit to it): counts as loading for the progress line. */
export function RouteLoading() {
  useEffect(() => busy.start(), []);
  return <Loading />;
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
      <h1 className="m-0 font-display text-4xl font-medium">{missing ? t("app.errors.not_found_title") : t("app.errors.generic_title")}</h1>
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
