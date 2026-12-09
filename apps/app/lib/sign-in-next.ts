// Screens only a signed-in person can open. A signed-out visit goes straight to sign-in, then back here.
const SIGNED_IN: readonly RegExp[] = [/^\/journal(\/patterns|\/ziwei\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/, /^\/chart\/(ask|reading\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/, /^\/own\/(new|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/ask)?)$/, /^\/ask\/[^/]+(\/pick)?$/, /^\/account$/, /^\/season\/(draw\/[a-z0-9-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/ask)?)$/, /^\/check-in\/[^/]+$/, /^\/guidance\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, /^\/desk(\/(log(\/[^/]+)?|earnings|profile|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/pick)?))?$/];

export const needsSignIn = (path: string) => SIGNED_IN.some((re) => re.test(path));

export const signInFor = (path: string) => `/sign-in?next=${encodeURIComponent(path)}`;

const BASE = "https://astro.invalid";

/** The screen to open after signing in: `next` only when it is one of Astro's signed-in screens, never another site. */
export function nextFrom(search: string): string | null {
  const raw = new URLSearchParams(search).get("next");
  if (!raw?.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE || !needsSignIn(url.pathname)) return null;
  return `${url.pathname}${url.search}`;
}
