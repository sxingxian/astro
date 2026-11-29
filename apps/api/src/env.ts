import { parseEnv, type AppVars } from "@astro/app-core/env";
import type { StepMessage } from "@astro/app-core/paid/types";

/** What the data Worker is given: the app's vars and secrets, plus its own. */
export interface RawEnv extends Record<string, unknown> {
  DATABASE_URL?: string;
  PASS_SECRET?: string;
  NEON_FETCH_ENDPOINT?: string;
  NEON_WS_PROXY?: string;
  GUEST_DRAWS?: RateLimit;
  ASSETS?: Fetcher;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_API_URL?: string;
  AI_KEY_ENCRYPTION_KEY?: string;
  AI_GATEWAY_URL?: string;
  READINGS?: Queue<StepMessage>;
}

/** Paid readings' settings. Present only when every one is set; otherwise the Ask screen says "paused". */
export interface PaidEnv {
  stripeKey: string;
  webhookSecret: string;
  /** Local runs only (tests and the local stack); never on a real address. */
  stripeApiUrl?: string;
  aiMasterKey: string;
  gatewayUrl: string;
  readings: Queue<StepMessage>;
}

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
        paid: paidEnv(raw, local)
      };
    }
  } catch {
    env = null;
  }
  parsed.set(raw, env);
  return env;
}

const HEX64 = /^[0-9a-f]{64}$/;
function paidEnv(raw: RawEnv, local: boolean): PaidEnv | undefined {
  const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: hook, AI_KEY_ENCRYPTION_KEY: master, AI_GATEWAY_URL: gw, READINGS: readings } = raw;
  if (!key || !/^(sk|rk)_(test|live)_/.test(key) || !hook?.startsWith("whsec_") || !master || !HEX64.test(master) || !readings) return undefined;
  if (!gw || !(gw.startsWith("https://") || (local && LOCAL_URL.test(gw)))) return undefined;
  return { stripeKey: key, webhookSecret: hook, stripeApiUrl: local ? raw.STRIPE_API_URL : undefined, aiMasterKey: master, gatewayUrl: gw, readings };
}
const LOCAL_URL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export const isSecure = (env: Env) => env.APP_URL.startsWith("https://");
