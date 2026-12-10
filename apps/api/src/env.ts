import { parseEnv, type AppVars } from "@astro/app-core/env";
import type { QueueMessage } from "@astro/app-core/paid/types";
import type { StripeMode } from "@astro/db/schema";
import type { WorkersAi } from "@astro/server";

/** What the data Worker is given: the app's vars and secrets, plus its own. */
export interface RawEnv extends Record<string, unknown> {
  DATABASE_URL?: string;
  PASS_SECRET?: string;
  NEON_FETCH_ENDPOINT?: string;
  NEON_WS_PROXY?: string;
  GUEST_DRAWS?: RateLimit;
  ASSETS?: Fetcher;
  /** Each Stripe mode has its own key and webhook secret. The unnamed pair (§22, first version) counts as the mode its key says. */
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_LIVE_SECRET_KEY?: string;
  STRIPE_LIVE_WEBHOOK_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_API_URL?: string;
  AI_KEY_ENCRYPTION_KEY?: string;
  AI_GATEWAY_URL?: string;
  /** Zi Wei Dou Shu: seals birth details and charts (64 hex characters). Separate from the AI key. */
  ZIWEI_DATA_KEY?: string;
  /** Numbers: seals birth details (64 hex characters). Separate from the Zi Wei and AI keys. */
  NUMBERS_DATA_KEY?: string;
  /** Numbers: the secret behind each person's daily lists (at least 32 characters). Changing it changes everyone's numbers. */
  NUMBERS_SEED_KEY?: string;
  READINGS?: Queue<QueueMessage>;
  /** Workers AI (wrangler "ai" binding): services of that type run through it, with no key. */
  AI?: WorkersAi;
  /** Metadosi's key for signed tarot calls (64 hex characters, a secret on both Workers). Unset: every call is refused. */
  PARTNER_METADOSI_KEY?: string;
  /** Partner calls per minute (rate limit binding). */
  PARTNER_CALLS?: RateLimit;
  /** Metadosi's `AstroEvents` entrypoint (service binding): told when a Telegram insight is ready or refunded. */
  METADOSI?: { call(envelope: unknown): Promise<unknown> };
}

/** Paid readings' settings. Present only when every one is set; otherwise the Ask screen says "paused". */
export interface StripeKeys {
  key: string;
  webhookSecret: string;
}

export interface PaidEnv {
  /** At least one mode is set. The portal's Stripe mode setting picks which one sells. */
  stripe: Partial<Record<StripeMode, StripeKeys>>;
  /** Local runs only (tests and the local stack); never on a real address. */
  stripeApiUrl?: string;
  aiMasterKey: string;
  gatewayUrl: string;
  readings: Queue<QueueMessage>;
}

/** Stripe for one mode, or null when that mode's keys aren't set. */
export const stripeForEnv = (paid: PaidEnv | undefined, outFetch: typeof fetch) => (mode: StripeMode) => {
  const k = paid?.stripe[mode];
  return k ? { key: k.key, apiUrl: paid?.stripeApiUrl, fetch: outFetch } : null;
};

export interface Env extends AppVars {
  DATABASE_URL: string;
  PASS_SECRET: string;
  /**
   * Local runs only (tests and the CPU budget check): where Neon's drivers send queries instead of Neon. Ignored
   * unless APP_URL is a local address, so they can never redirect production queries.
   */
  NEON_FETCH_ENDPOINT?: string;
  NEON_WS_PROXY?: string;
  GUEST_DRAWS?: RateLimit;
  paid?: PaidEnv;
  /** Zi Wei Dou Shu's data key; without it charts can't be saved or read and the Chart tab stays hidden. */
  ziweiKey?: string;
  /** Numbers' data key and seed key; without both the Numbers tab stays hidden. */
  numbersKey?: string;
  numbersSeed?: string;
}

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const parsed = new WeakMap<object, Env | null>();

/** The settings if all are present and valid; otherwise null (the caller answers 500 without saying which). */
export function checkEnv(raw: RawEnv | undefined): Env | null {
  if (!raw) return null;
  if (parsed.has(raw)) return parsed.get(raw)!;
  let env: Env | null = null;
  try {
    const app = parseEnv(raw);
    const { DATABASE_URL, PASS_SECRET } = raw;
    const local = LOCAL.test(app.APP_URL);
    // On a real address the guest draw limit must be bound: without it guests could draw without limit.
    if (DATABASE_URL?.startsWith("postgres") && (PASS_SECRET?.length ?? 0) >= 32 && (local || raw.GUEST_DRAWS)) {
      env = {
        ...app,
        DATABASE_URL,
        PASS_SECRET: PASS_SECRET!,
        NEON_FETCH_ENDPOINT: local ? raw.NEON_FETCH_ENDPOINT : undefined,
        NEON_WS_PROXY: local ? raw.NEON_WS_PROXY : undefined,
        GUEST_DRAWS: raw.GUEST_DRAWS,
        paid: paidEnv(raw, local),
        ziweiKey: dataKey(raw.ZIWEI_DATA_KEY),
        numbersKey: dataKey(raw.NUMBERS_DATA_KEY),
        numbersSeed: typeof raw.NUMBERS_SEED_KEY === "string" && raw.NUMBERS_SEED_KEY.trim().length >= 32 && raw.NUMBERS_SEED_KEY.trim().length <= 256 ? raw.NUMBERS_SEED_KEY.trim() : undefined
      };
    }
  } catch {
    env = null;
  }
  parsed.set(raw, env);
  return env;
}

const HEX64 = /^[0-9a-f]{64}$/;
/**
 * A 64-character hex data key (Zi Wei, Numbers). Pasting into the dashboard can add a space or line break, and some
 * generators write A–F: neither changes the key, so both are forgiven. Anything else is no key at all.
 */
export function dataKey(v: unknown): string | undefined {
  const k = typeof v === "string" ? v.trim().toLowerCase() : "";
  return HEX64.test(k) ? k : undefined;
}
/** A mode's keys, only if the key really is that mode's (rk_test_ / rk_live_), so the two can never be swapped. */
function keysFor(raw: RawEnv, mode: StripeMode): StripeKeys | undefined {
  const legacy = raw.STRIPE_SECRET_KEY?.match(/^(?:sk|rk)_(test|live)_/)?.[1] === mode;
  const key = (mode === "test" ? raw.STRIPE_TEST_SECRET_KEY : raw.STRIPE_LIVE_SECRET_KEY) ?? (legacy ? raw.STRIPE_SECRET_KEY : undefined);
  const hook = (mode === "test" ? raw.STRIPE_TEST_WEBHOOK_SECRET : raw.STRIPE_LIVE_WEBHOOK_SECRET) ?? (legacy ? raw.STRIPE_WEBHOOK_SECRET : undefined);
  return key && new RegExp(`^(sk|rk)_${mode}_`).test(key) && hook?.startsWith("whsec_") ? { key, webhookSecret: hook } : undefined;
}

function paidEnv(raw: RawEnv, local: boolean): PaidEnv | undefined {
  const { AI_KEY_ENCRYPTION_KEY: master, AI_GATEWAY_URL: gw, READINGS: readings } = raw;
  const test = keysFor(raw, "test");
  const live = keysFor(raw, "live");
  if ((!test && !live) || !master || !HEX64.test(master) || !readings) return undefined;
  if (!gw || !(gw.startsWith("https://") || (local && LOCAL_URL.test(gw)))) return undefined;
  return { stripe: { ...(test ? { test } : {}), ...(live ? { live } : {}) }, stripeApiUrl: local ? raw.STRIPE_API_URL : undefined, aiMasterKey: master, gatewayUrl: gw, readings };
}
const LOCAL_URL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export const isSecure = (env: Env) => env.APP_URL.startsWith("https://");
