"use client";

/**
 * After a deploy, a portal tab opened earlier can ask for the old build's page files, which are gone. Loading the
 * page again picks up the new build. The guard stops a loop if the files are missing for another reason.
 */
const KEY = "astro-admin:stale-reload";
const GUARD_MS = 30_000;
let reloading = false;

export const isStaleChunk = (e: unknown): boolean =>
  e instanceof Error && (e.name === "ChunkLoadError" || /Loading chunk|Failed to load chunk|dynamically imported module|Importing a module script failed/i.test(e.message));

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
    return false;
  }
  reloading = true;
  window.location.reload();
  return true;
}
