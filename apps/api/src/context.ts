import { asLocale, type Locale } from "@astro/copy";
import type { AnyDb } from "@astro/db";
import { createHttpDb } from "@astro/db/http";
import { createWsDb } from "@astro/db/ws";
import { PASS_COOKIE, PASS_TTL_S, readPass, signPass } from "@astro/server/pass";
import { neonConfig } from "@neondatabase/serverless";
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { isSecure, type Env, type RawEnv } from "./env";
import { lookupSession, sessionToken } from "./session";

export interface Who {
  uid: string;
  sid: string;
  reader: boolean;
  tz: string;
  email: string;
  emailVerified: boolean;
  twoFactor: boolean;
  locale: "en" | "zh";
}

export interface Deps {
  /** The HTTPS database client for a request (tests pass one on the local Neon stand-in). */
  db?: (env: Env) => AnyDb;
  /** A WebSocket client for one request's interactive transaction; `end` runs after the response. */
  txDb?: (env: Env) => { db: AnyDb; end: () => Promise<void> };
  now?: () => number;
  /** Outside calls (Stripe, AI services); tests pass stand-ins. */
  fetch?: typeof fetch;
}

export interface Vars {
  env: Env;
  db: () => AnyDb;
  txDb: () => AnyDb;
  now: () => number;
  fetch: typeof fetch;
}

export type AppEnv = { Bindings: RawEnv; Variables: Vars };
export type C = Context<AppEnv>;
export type App = Hono<AppEnv>;

// One HTTPS client per isolate: it holds no connection, and building it reads the whole schema.
const clients = new Map<string, AnyDb>();
export function httpDb(env: Env): AnyDb {
  if (env.NEON_FETCH_ENDPOINT) neonConfig.fetchEndpoint = env.NEON_FETCH_ENDPOINT;
  let client = clients.get(env.DATABASE_URL);
  if (!client) clients.set(env.DATABASE_URL, (client = createHttpDb(env.DATABASE_URL)));
  return client;
}
export const wsDb = (env: Env) => createWsDb(env.DATABASE_URL, { wsProxy: env.NEON_WS_PROXY });

const passOptions = (env: Env) => ({ path: "/api", secure: isSecure(env), httpOnly: true, sameSite: "Lax" as const });

/** A guest's language (an account keeps its own in the database); anything but "zh" reads as English. */
export const LOCALE_COOKIE = "astro-locale";
const LOCALE_MAX_AGE_S = 400 * 24 * 60 * 60;

/** The browser's first choice, when it is Simplified Chinese (zh, zh-CN, zh-SG, zh-Hans…); otherwise English. */
export function browserLocale(acceptLanguage: string | undefined): Locale {
  const first = (acceptLanguage ?? "").split(",")[0]?.split(";")[0]?.trim().toLowerCase() ?? "";
  return /^zh(-(cn|sg|my|hans)(-.*)?)?$/.test(first) ? "zh" : "en";
}

/** The language for this request: the account's when signed in, else the guest's choice, else the browser's. */
export const localeOf = (c: C, w: Who | null): Locale => {
  if (w) return w.locale;
  const chosen = getCookie(c, LOCALE_COOKIE);
  return chosen ? asLocale(chosen) : browserLocale(c.req.header("accept-language"));
};

/** Remembers the language in this browser, so it stays after signing out. */
export function rememberLocale(c: C, locale: Locale) {
  setCookie(c, LOCALE_COOKIE, locale, { path: "/", secure: isSecure(c.get("env")), httpOnly: true, sameSite: "Lax", maxAge: LOCALE_MAX_AGE_S });
}

export function clearPass(c: C) {
  deleteCookie(c, PASS_COOKIE, passOptions(c.get("env")));
}

/** Who is signed in: from the pass when it is genuine and current, otherwise from Neon (and a fresh pass). */
export async function who(c: C): Promise<Who | null> {
  const env = c.get("env");
  const now = c.get("now")();
  const token = await sessionToken(c.req.header("cookie"), env.BETTER_AUTH_SECRET, isSecure(env));
  if (!token) return null;
  const pass = await readPass(getCookie(c, PASS_COOKIE), token, env.PASS_SECRET, now);
  if (pass) {
    c.header("x-astro-pass", "hit");
    return { uid: pass.uid, sid: pass.sid, reader: pass.reader, tz: pass.tz, email: pass.email, emailVerified: pass.ev, twoFactor: pass.tf, locale: pass.lc };
  }
  return refreshWho(c, token);
}

/**
 * Who is signed in, always checked in Neon (sensitive actions: password, email, two-step, delete, sign out other
 * sessions). Also refreshes the pass.
 */
export async function whoFresh(c: C): Promise<Who | null> {
  const env = c.get("env");
  const token = await sessionToken(c.req.header("cookie"), env.BETTER_AUTH_SECRET, isSecure(env));
  return token ? refreshWho(c, token) : null;
}

async function refreshWho(c: C, token: string): Promise<Who | null> {
  const env = c.get("env");
  const s = await lookupSession(c.get("db")(), token);
  if (!s) {
    clearPass(c);
    return null;
  }
  const fresh = await signPass({ uid: s.uid, sid: s.sid, reader: s.reader, tz: s.timeZone, email: s.email, ev: s.emailVerified, tf: s.twoFactor, lc: s.locale }, token, env.PASS_SECRET, c.get("now")());
  setCookie(c, PASS_COOKIE, fresh, { ...passOptions(env), maxAge: PASS_TTL_S });
  c.header("x-astro-pass", "refresh");
  return { uid: s.uid, sid: s.sid, reader: s.reader, tz: s.timeZone, email: s.email, emailVerified: s.emailVerified, twoFactor: s.twoFactor, locale: s.locale };
}
