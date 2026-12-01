import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { WorkersAi } from "@astro/server";
import { z } from "zod";

const onOff = z.enum(["on", "off"]);

const schema = z.object({
  ADMIN_URL: z.url(),
  APP_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  EMAIL_FROM: z.string().min(3),
  MAIL_DRIVER: z.enum(["resend", "outbox"]),
  RESEND_API_KEY: z.string().optional(),
  TURNSTILE_MODE: onOff,
  TURNSTILE_SECRET_KEY: z.string().optional(),
  PUBLIC_TURNSTILE_SITE_KEY: z.string(),
  HIBP_CHECK: onOff,
  /** Encrypts AI service keys (AES-256-GCM). 32 bytes as 64 hex characters. */
  AI_KEY_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/, "must be 64 hex characters"),
  AI_GATEWAY_URL: z.url(),
  /** The landing page's Workers Builds Deploy Hook. Publishing landing text calls it. The URL is the credential. */
  LANDING_DEPLOY_HOOK_URL: z.url().optional(),
  OWNER_ALERTS: onOff.default("on"),
  /** Restricted Stripe keys with Products and Prices write only, one per mode. Unset: that mode's prices can't sync. */
  STRIPE_TEST_PRICES_KEY: z.string().regex(/^(rk|sk)_test_[A-Za-z0-9]+$/, "must be a Stripe test key").optional(),
  STRIPE_LIVE_PRICES_KEY: z.string().regex(/^(rk|sk)_live_[A-Za-z0-9]+$/, "must be a Stripe live key").optional(),
  /** The first version's single key (§22): counts as the mode its prefix says. */
  STRIPE_PRICES_KEY: z.string().regex(/^(rk|sk)_(test|live)_[A-Za-z0-9]+$/, "must be a Stripe key").optional(),
  /** Local tests only: a stand-in for Stripe. Refused on production. */
  STRIPE_API_URL: z.url().optional()
});

export type AdminEnvVars = z.infer<typeof schema>;
export type Env = AdminEnvVars & { HYPERDRIVE: Hyperdrive; READINGS?: Queue<unknown>; AI?: WorkersAi };

const PRODUCTION_HOST = "https://astro.midnightpoetry.studio";

/** Validates the portal's vars and secrets. Refuses development shortcuts on the production address. */
export function parseEnv(raw: Record<string, unknown>): AdminEnvVars {
  const parsed = schema.safeParse(raw);
  // A plain Error naming each broken setting and its rule, never its value: the Worker's logs drop zod's message.
  if (!parsed.success) {
    const broken = parsed.error.issues.map((i) => `${i.path.join(".")} (${raw[String(i.path[0])] === undefined ? "missing" : i.message})`);
    throw new Error(`Admin settings are not valid: ${broken.join(", ")}`);
  }
  const env = parsed.data;
  if (env.ADMIN_URL.startsWith(PRODUCTION_HOST)) {
    if (env.MAIL_DRIVER === "outbox") throw new Error("MAIL_DRIVER=outbox is not allowed in production");
    if (env.TURNSTILE_MODE === "off") throw new Error("TURNSTILE_MODE=off is not allowed in production");
    if (env.HIBP_CHECK === "off") throw new Error("HIBP_CHECK=off is not allowed in production");
    if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is required in production");
    if (!env.TURNSTILE_SECRET_KEY) throw new Error("TURNSTILE_SECRET_KEY is required in production");
    if (!env.AI_GATEWAY_URL.startsWith("https://")) throw new Error("AI_GATEWAY_URL must be https in production");
    if (!env.LANDING_DEPLOY_HOOK_URL?.startsWith("https://")) throw new Error("LANDING_DEPLOY_HOOK_URL is required in production");
    if (env.STRIPE_API_URL) throw new Error("STRIPE_API_URL is not allowed in production");
  }
  if (env.TURNSTILE_MODE === "on" && !env.TURNSTILE_SECRET_KEY) throw new Error("TURNSTILE_SECRET_KEY is required when TURNSTILE_MODE=on");
  return env;
}

export function getEnv(): Env {
  const { env } = getCloudflareContext();
  const raw = env as unknown as Record<string, unknown> & { HYPERDRIVE: Hyperdrive };
  const { READINGS, AI } = raw as { READINGS?: Queue<unknown>; AI?: WorkersAi };
  return { ...parseEnv(raw), HYPERDRIVE: raw.HYPERDRIVE, READINGS, AI };
}

/** Stripe for the Pricing screen in one mode, or null when that mode's key isn't set. */
export function pricesStripe(env: AdminEnvVars, mode: "test" | "live") {
  const legacy = env.STRIPE_PRICES_KEY?.match(/^(?:sk|rk)_(test|live)_/)?.[1] === mode ? env.STRIPE_PRICES_KEY : undefined;
  const key = (mode === "test" ? env.STRIPE_TEST_PRICES_KEY : env.STRIPE_LIVE_PRICES_KEY) ?? legacy;
  return key ? { key, apiUrl: env.STRIPE_API_URL } : null;
}
