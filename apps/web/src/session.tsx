import type { Locale, T } from "@astro/copy";
import { app } from "@astro/copy/app";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { CopyProvider } from "@/components/CopyProvider";
import { postJson } from "@/lib/client";
import { api } from "./api";
import { loadChinese } from "./chinese";

export interface SessionUser {
  id: string;
  email: string;
  emailVerified: boolean;
  twoFactor: boolean;
  reader: boolean;
  timeZone: string;
}

export interface SessionData {
  user: SessionUser | null;
  /** The page's language: the account's, or this browser's for a guest. */
  locale: Locale;
  wording: { app: Record<string, string>; meanings: Record<string, string> };
  maintenance: { on: boolean; title: string; body: string };
  preview: boolean;
  config: { turnstileMode: "on" | "off"; turnstileSiteKey: string };
  /** Optional parts the owner switched on (missing from an older API: treat as off). */
  features?: { ziwei: boolean; numbers?: boolean };
}

export type { T };

interface Session extends SessionData {
  t: T;
  /** Reads the session again, e.g. after a role change, without reloading the page. */
  reload: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

/** The app's wording: built-in defaults (Chinese ones when given) with the owner's published overrides (or a preview) on top. */
export function appStrings(overrides: Record<string, string>, zh?: Readonly<Record<string, string>> | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(app)) out[k] = overrides[k] ?? zh?.[k] ?? v.default;
  return out;
}

/** `<html lang>` follows the page's language, for screen readers, fonts and line breaking. */
const HTML_LANG: Record<Locale, string> = { en: "en-GB", zh: "zh-Hans" };

/**
 * A link from the Chinese landing page carries ?lang=zh (and the English one may carry ?lang=en): the choice is
 * saved like the language switch, then the address is tidied. Only "en" and "zh" are read.
 */
async function languageFromLink(current: Locale): Promise<boolean> {
  const sp = new URLSearchParams(window.location.search);
  const asked = sp.get("lang");
  if (asked !== "en" && asked !== "zh") return false;
  sp.delete("lang");
  const rest = sp.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
  if (asked === current) return false;
  return (await postJson("/api/locale", { locale: asked }, {}, "PUT")).ok;
}

/** The session, plus the Chinese wording and meanings when the page is in Chinese. */
async function loadSession(): Promise<{ data: SessionData; zh: Readonly<Record<string, string>> | null }> {
  let data = await api<SessionData>("/api/session");
  if (await languageFromLink(data.locale)) data = await api<SessionData>("/api/session");
  const locale = data.locale === "zh" ? "zh" : "en";
  return { data: { ...data, locale }, zh: locale === "zh" ? await loadChinese() : null };
}

const fill = (text: string, values?: Readonly<Record<string, string>>) => (values ? text.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, k: string) => values[k] ?? m) : text);

/** Loads who is signed in, the wording and the maintenance state once per page, then renders the page. */
export function SessionProvider({ children, fallback, failed }: { children: ReactNode; fallback: ReactNode; failed: ReactNode }) {
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof loadSession>> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    loadSession().then(setLoaded, () => setError(true));
  }, []);
  const value = useMemo<(Session & { strings: Record<string, string> }) | null>(() => {
    if (!loaded) return null;
    const { data, zh } = loaded;
    const strings = appStrings(data.wording.app, zh);
    const t = Object.assign((key: Parameters<T>[0], values?: Readonly<Record<string, string>>) => fill(strings[key] ?? key, values), { locale: data.locale });
    return { ...data, strings, t, reload: () => loadSession().then(setLoaded, () => undefined) };
  }, [loaded]);
  useEffect(() => {
    if (value) document.documentElement.lang = HTML_LANG[value.locale];
  }, [value]);
  if (error) return <>{failed}</>;
  if (!value) return <>{fallback}</>;
  return (
    <Ctx.Provider value={value}>
      <CopyProvider strings={value.strings} locale={value.locale}>
        {children}
      </CopyProvider>
    </Ctx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

/** Sets the tab title the way the Next.js app did ("Journal · Astro"). */
export function useTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Astro` : "Astro";
  }, [title]);
}
