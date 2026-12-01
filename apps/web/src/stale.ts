/**
 * After a deploy, a tab opened earlier still asks for the old build's screen files, which are gone. Loading the page
 * again picks up the new build. The guard stops a loop if the files are missing for another reason.
 */
const KEY = "astro:stale-reload";
const GUARD_MS = 30_000;
let reloading = false;

/** Messages Chrome, Firefox and Safari give when a screen's file can't be fetched. */
export const isStaleChunk = (e: unknown): boolean =>
  e instanceof Error && /dynamically imported module|Importing a module script failed|Unable to preload/i.test(e.message);

/** Reloads the page unless it already did in the last 30 s. Returns whether a reload is under way. */
export function reloadOnce(): boolean {
  // Both the import's error event and the screen's error boundary can ask; the first one's reload is enough.
  if (reloading) return true;
  // Offline, a reload would only swap Astro's Try again for the browser's own error page.
  if (navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < GUARD_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // No storage (private mode, blocked): without a guard a reload could loop, so leave it to the Try again button.
    return false;
  }
  reloading = true;
  window.location.reload();
  return true;
}
