/** Why an API call didn't give data: signed out, paused, missing, or anything else. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(code);
  }
}

/** The longest one try waits. A phone's connection can freeze without failing (24 Dec: 66 seconds), and would hang for good. */
const LIMIT_MS = 12_000;

/**
 * GET from the data Worker, tried again once if no answer comes in time. Always same-origin and never cached by the browser. Passes `astro-preview` along, so
 * draft wording and documents can be previewed on any screen.
 */
export async function api<T>(path: string, tries = 2): Promise<T> {
  const preview = new URLSearchParams(window.location.search).get("astro-preview");
  const url = preview ? `${path}${path.includes("?") ? "&" : "?"}astro-preview=${encodeURIComponent(preview)}` : path;
  const late = (e: unknown) => (e as Error | null)?.name === "TimeoutError";
  let res: Response;
  let body: unknown;
  try {
    res = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout?.(LIMIT_MS) });
    body = await res.json().catch((e: unknown) => {
      if (res.ok || late(e)) throw e;
      return {};
    });
  } catch (e) {
    if (late(e) && tries > 1) return api<T>(path, tries - 1);
    throw new ApiError(0, "network");
  }
  if (res.ok) return body as T;
  throw new ApiError(res.status, (body as { error?: string }).error ?? "request_failed");
}

