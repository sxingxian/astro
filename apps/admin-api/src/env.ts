/** What the Worker is given: vars and secrets from wrangler.jsonc and the Cloudflare dashboard. */
export interface RawEnv extends Record<string, unknown> {
  ADMIN_URL?: string;
  BETTER_AUTH_SECRET?: string;
  DATABASE_URL?: string;
  PASS_SECRET?: string;
  NEON_FETCH_ENDPOINT?: string;
}

export interface Env {
  ADMIN_URL: string;
  /** The same value as astro-admin's: it checks the portal's sign-in cookie. */
  BETTER_AUTH_SECRET: string;
  /** Neon, astro_admin role. */
  DATABASE_URL: string;
  /** Signs the five-minute staff pass. */
  PASS_SECRET: string;
  /** Local tests only: where Neon's driver sends queries. Ignored unless ADMIN_URL is a local address. */
  NEON_FETCH_ENDPOINT?: string;
}

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;
const parsed = new WeakMap<object, Env | null>();

/** The settings if all are present and valid; otherwise null (the caller answers 500 without saying which). */
export function checkEnv(raw: RawEnv | undefined): Env | null {
  if (!raw) return null;
  if (parsed.has(raw)) return parsed.get(raw)!;
  const { ADMIN_URL, BETTER_AUTH_SECRET, DATABASE_URL, PASS_SECRET } = raw;
  const local = typeof ADMIN_URL === "string" && LOCAL.test(ADMIN_URL);
  const env =
    typeof ADMIN_URL === "string" &&
    (ADMIN_URL.startsWith("https://") || local) &&
    (BETTER_AUTH_SECRET?.length ?? 0) >= 32 &&
    DATABASE_URL?.startsWith("postgres") &&
    (PASS_SECRET?.length ?? 0) >= 32 &&
    PASS_SECRET !== BETTER_AUTH_SECRET
      ? { ADMIN_URL, BETTER_AUTH_SECRET: BETTER_AUTH_SECRET!, DATABASE_URL: DATABASE_URL!, PASS_SECRET: PASS_SECRET!, NEON_FETCH_ENDPOINT: local ? raw.NEON_FETCH_ENDPOINT : undefined }
      : null;
  parsed.set(raw, env);
  return env;
}

export const isSecure = (env: Env) => env.ADMIN_URL.startsWith("https://");

/** Hono's view of a request: the raw bindings, plus the checked settings, database and clock set per request. */
export type AppEnv = { Bindings: RawEnv; Variables: { env: Env; db: () => import("@astro/db").AnyDb; now: () => number } };
