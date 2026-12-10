import { getEnv } from "@/lib/env";

/** Whether astro-api accepted each feature's data key; null when it couldn't be asked (the portal then says nothing). */
export type ApiKeys = { ziwei: boolean; numbers: boolean } | null;

/**
 * Asks astro-api's health check, which says only yes or no per key. Two seconds at most, so a slow API never holds up
 * the Settings screen.
 */
export async function apiKeys(): Promise<ApiKeys> {
  try {
    const res = await fetch(`${getEnv().APP_URL}/api/health`, { signal: AbortSignal.timeout(2000), cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { keys?: { ziwei?: unknown; numbers?: unknown } };
    const k = body.keys;
    return k && typeof k.ziwei === "boolean" && typeof k.numbers === "boolean" ? { ziwei: k.ziwei, numbers: k.numbers } : null;
  } catch {
    return null;
  }
}
