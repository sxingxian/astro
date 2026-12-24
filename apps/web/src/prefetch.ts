import { api } from "./api";

/**
 * Screen data read ahead of time, so moving to a screen can wait for its data with the old screen still up, then
 * show the new one whole. One request per address; the result waits for the screen to pick it up once.
 */
const KEEP_MS = 5_000;
const inflight = new Map<string, Promise<unknown>>();
const ready = new Map<string, { data: unknown; at: number }>();

/** Starts reading `path`, or joins the read already under way. */
export function prefetch<T>(path: string, fetcher: (path: string) => Promise<T> = api<T>): Promise<T> {
  const running = inflight.get(path) as Promise<T> | undefined;
  if (running) return running;
  const p = fetcher(path);
  inflight.set(path, p);
  p.then(
    (data) => void ready.set(path, { data, at: Date.now() }),
    () => undefined
  ).finally(() => {
    if (inflight.get(path) === p) inflight.delete(path);
  });
  return p;
}

/** The read of `path` still under way, if any. */
export const joinInflight = <T>(path: string) => inflight.get(path) as Promise<T> | undefined;

/** The data read ahead for `path`, once, if it's recent; later visits read afresh. */
export function takeReady<T>(path: string): T | undefined {
  const hit = ready.get(path);
  ready.delete(path);
  return hit && Date.now() - hit.at <= KEEP_MS ? (hit.data as T) : undefined;
}

/** Resolves when `work` settles or after `ms`, whichever is first. Never rejects. */
export const within = (work: Promise<unknown>, ms: number) =>
  Promise.race([work.then(
    () => undefined,
    () => undefined
  ), new Promise<void>((r) => setTimeout(r, ms))]);

/**
 * The last answer for the screens people move between, in this tab's memory only. Shown while a slow connection brings
 * the new one. Only addresses that never send the person on to another screen: an old answer there could bounce them; nor forms, which keep what they opened with.
 */
const KEPT = /^\/api\/(today|journal|patterns|promise|pass|ask\/options|numbers\/(me|today(\/full)?|history|date\/[\d-]+)|ziwei\/(me|ask|readings|people|pass|day))(\?|$)/;
const LAST_MS = 10 * 60_000;
const last = new Map<string, { data: unknown; at: number }>();
export const remember = (path: string, data: unknown) => void (KEPT.test(path) && last.set(path, { data, at: Date.now() }));
export function lastSeen<T>(path: string): T | undefined {
  const hit = last.get(path);
  return hit && Date.now() - hit.at <= LAST_MS ? (hit.data as T) : undefined;
}
