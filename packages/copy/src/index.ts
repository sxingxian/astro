import { app } from "./app.ts";
import { email } from "./email.ts";
import { landing } from "./landing.ts";
import { legal } from "./legal.ts";
import type { CopyEntry, EntrySpec, Locale, Surface } from "./types.ts";
import { placeholdersIn } from "./validate.ts";

export type LandingKey = keyof typeof landing;
export type AppKey = keyof typeof app;
export type EmailKey = keyof typeof email;
export type LegalKey = keyof typeof legal;
export type CopyKey = LandingKey | AppKey | EmailKey | LegalKey;
/** Looks up app or email wording by key, filling {placeholders}. */
/** A wording lookup; `locale` says which language it speaks (emails use it for dates). */
export type T = ((key: AppKey | EmailKey, values?: Readonly<Record<string, string>>) => string) & { readonly locale?: Locale };

function build<K extends string>(surface: Surface, specs: Record<K, EntrySpec>): Record<K, CopyEntry> {
  return Object.fromEntries(
    (Object.entries(specs) as [K, EntrySpec][]).map(([key, s]) => [key, { ...s, key, surface, placeholders: s.format === "doc" ? [] : placeholdersIn(s.default) }])
  ) as unknown as Record<K, CopyEntry>;
}

/** Every piece of editable wording. Defaults live here; overrides and published versions live in the database. */
export const catalogue: Record<CopyKey, CopyEntry> = {
  ...build("landing", landing),
  ...build("app", app),
  ...build("email", email),
  ...build("legal", legal)
};

export const isCopyKey = (k: string): k is CopyKey => Object.hasOwn(catalogue, k);

/**
 * An entry's built-in wording in a language. Chinese defaults are a separate module (`@astro/copy/zh`), passed in by
 * the caller, so English pages never load them. Legal pages have no Chinese: they stay English.
 */
export function defaultFor(entry: CopyEntry, locale: Locale, zh?: Readonly<Record<string, string>>): string {
  return locale === "zh" && entry.surface !== "legal" ? (zh?.[entry.key] ?? entry.default) : entry.default;
}
export const entriesFor = (surface: Surface): CopyEntry[] => Object.values(catalogue).filter((e) => e.surface === surface);

export type { CopyEntry, Locale, Surface } from "./types.ts";
export { asLocale, LOCALES } from "./types.ts";
export { fill, placeholdersIn, resolve, validateOverride } from "./validate.ts";
export { DOC_LIMITS, parseDoc, safeHref, stripHidden, type Block, type Doc, type Inline } from "./doc.ts";
export { formatDate, formatMonth, MONTHS, weekdayOf } from "./dates.ts";
