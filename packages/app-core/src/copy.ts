import { asLocale, catalogue, defaultFor, type Locale } from "@astro/copy";
import { zh } from "@astro/copy/zh";
import { and, desc, eq, gt, schema, type AnyDb } from "@astro/db";

export type Kind = "app" | "meanings" | "terms" | "privacy" | "guidelines";
export type { Locale, T } from "@astro/copy";
import type { T } from "@astro/copy";

const TTL_MS = 60_000;
/** After a failed read, the last wording is kept and the database is asked again this much later. */
const RETRY_MS = 5_000;
export const READ_TIMEOUT_MS = 1_500;
// Keyed "<kind>:<locale>": each language has its own published versions.
const live = new Map<string, { snapshot: Record<string, string>; at: number }>();
const slot = (kind: Kind, locale: Locale) => `${kind}:${locale}`;
export const PREVIEW_ID = /^[A-Za-z0-9_-]{22}$/;

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms))]);
}

/**
 * The newest published snapshot of a kind. Each isolate keeps it for a minute, so a publish shows within ~60 s.
 * If the database can't be read, pages keep working: the last wording this isolate saw (or the defaults) is used,
 * and the read is tried again a few seconds later rather than on every request.
 */
export async function liveSnapshot(db: AnyDb, kind: Kind, useCache = true, locale: Locale = "en"): Promise<Record<string, string>> {
  const key = slot(kind, locale);
  const hit = live.get(key);
  if (useCache && liveFresh(kind, locale)) return hit!.snapshot;
  try {
    const [row] = await withTimeout(
      db
        .select({ snapshot: schema.textVersion.snapshot })
        .from(schema.textVersion)
        .where(and(eq(schema.textVersion.kind, kind), eq(schema.textVersion.locale, locale)))
        .orderBy(desc(schema.textVersion.id))
        .limit(1),
      READ_TIMEOUT_MS
    );
    const snapshot = row?.snapshot ?? {};
    live.set(key, { snapshot, at: Date.now() });
    return snapshot;
  } catch (e) {
    console.error(`published ${kind} (${locale}) wording unavailable, using the last known wording`, e instanceof Error ? e.name : "error");
    const snapshot = hit?.snapshot ?? {};
    live.set(key, { snapshot, at: Date.now() - TTL_MS + RETRY_MS });
    return snapshot;
  }
}

/** Whether this isolate's copy of a kind's published wording is recent enough to use. */
export function liveFresh(kind: Kind, locale: Locale = "en"): boolean {
  const hit = live.get(slot(kind, locale));
  const age = hit ? Date.now() - hit.at : Infinity;
  return age >= 0 && age < TTL_MS; // an entry dated in the future (the clock moved back) is out of date
}

/** Keeps a snapshot read elsewhere (in a combined query), as `liveSnapshot` would. */
export function rememberLive(kind: Kind, snapshot: Record<string, string>, locale: Locale = "en"): void {
  live.set(slot(kind, locale), { snapshot, at: Date.now() });
}

/**
 * A current preview link's language (any kind), or null: pages show the preview bar only while it is current, in the
 * language its drafts are in.
 */
export async function previewLive(db: AnyDb, previewId: string | null | undefined): Promise<Locale | null> {
  if (!previewId || !PREVIEW_ID.test(previewId)) return null;
  try {
    const [row] = await withTimeout(
      db.select({ locale: schema.textPreview.locale }).from(schema.textPreview).where(and(eq(schema.textPreview.id, previewId), gt(schema.textPreview.expiresAt, new Date()))).limit(1),
      READ_TIMEOUT_MS
    );
    return row ? asLocale(row.locale) : null;
  } catch {
    return null;
  }
}

/** A draft snapshot shown to whoever has a valid, unexpired preview id for this kind and language. Never cached. */
export async function previewSnapshot(db: AnyDb, kind: Kind, previewId: string | null | undefined, locale: Locale = "en"): Promise<Record<string, string> | null> {
  if (!previewId || !PREVIEW_ID.test(previewId)) return null;
  try {
    const [row] = await withTimeout(
      db
        .select({ snapshot: schema.textPreview.snapshot })
        .from(schema.textPreview)
        .where(and(eq(schema.textPreview.id, previewId), eq(schema.textPreview.kind, kind), eq(schema.textPreview.locale, locale), gt(schema.textPreview.expiresAt, new Date())))
        .limit(1),
      READ_TIMEOUT_MS
    );
    return row?.snapshot ?? null;
  } catch (e) {
    console.error("preview wording unavailable", e instanceof Error ? e.name : "error");
    return null;
  }
}

const fill = (text: string, values?: Readonly<Record<string, string>>) => (values ? text.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, k: string) => values[k] ?? m) : text);

/** The app's and emails' wording in a language: published overrides (or a preview) over that language's defaults. */
export async function loadCopy(db: AnyDb, opts: { cache?: boolean; previewId?: string | null; locale?: Locale } = {}): Promise<T> {
  const locale = opts.locale ?? "en";
  const overrides = (await previewSnapshot(db, "app", opts.previewId, locale)) ?? (await liveSnapshot(db, "app", opts.cache ?? true, locale));
  return Object.assign((key: Parameters<T>[0], values?: Readonly<Record<string, string>>) => fill(overrides[key] ?? defaultFor(catalogue[key], locale, zh), values), { locale });
}

/**
 * Email wording in the recipient's language. Cached like the app's wording, so a batch of emails costs at most one
 * read per language; if it can't be read, the defaults in that language are used.
 */
export async function emailWording(db: AnyDb, locale: unknown): Promise<T> {
  const lang = asLocale(locale);
  try {
    return await loadCopy(db, { locale: lang });
  } catch {
    return Object.assign((key: Parameters<T>[0], values?: Readonly<Record<string, string>>) => fill(defaultFor(catalogue[key], lang, zh), values), { locale: lang });
  }
}

/** The preview id the proxy passed on from ?astro-preview=, if any. */
