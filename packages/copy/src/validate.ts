import { parseDoc } from "./doc.ts";
import type { CopyEntry } from "./types.ts";

/** The {name} placeholders a text uses, sorted and without repeats. */
export function placeholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map((m) => m[1]!))].sort();
}

// Line breaks (\n, \r) are checked separately; every other control character is refused.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/;
// Characters that can hide or reorder text: C1 controls, zero-width marks, line/paragraph separators,
// bidirectional embeddings, overrides and isolates, word joiners and the byte-order mark.
const INVISIBLE = /[\u0080-\u009F\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;
// A web address: links in emails come only from Astro's own {placeholders}.
// In any script, with the full-width dots some keyboards type (пример.рф, 例え。テスト).
const WEB_ADDRESS = /https?:\/\/|www\.|(?<![\p{L}\p{N}_-])[\p{L}\p{N}-]+([.。．｡][\p{L}\p{N}-]+)*[.。．｡]\p{L}{2,}(?![\p{L}\p{N}])/iu;
// In Chinese, "。" ends a sentence: "Astro。请确认" is two sentences, not a web address. A "。" followed by a Chinese
// character is read as a break between sentences; "example。com" and "例子.中国" still count as addresses.
const SENTENCE_STOP = /。(?=\p{Script=Han})/gu;

/** Whether text holds a web address (in any script), not counting Chinese full stops between sentences. */
export function hasWebAddress(text: string): boolean {
  return WEB_ADDRESS.test(text.replace(SENTENCE_STOP, " "));
}

/**
 * Whether an override can replace an entry's default. Markup is allowed as plain text: every surface renders
 * wording escaped, never as HTML.
 */
export function validateOverride(entry: CopyEntry, value: string): { ok: true } | { ok: false; reason: "too_long" | "placeholders" | "control_chars" | "invisible_chars" | "line_breaks" | "links" | "empty" | "doc_invalid" | "doc_too_large" } {
  if (entry.format === "doc") {
    const r = parseDoc(value);
    return r.ok ? { ok: true } : r;
  }
  if (value.trim() === "") return { ok: false, reason: "empty" };
  if (CONTROL.test(value)) return { ok: false, reason: "control_chars" };
  if (INVISIBLE.test(value)) return { ok: false, reason: "invisible_chars" };
  if (entry.surface === "email" && hasWebAddress(value)) return { ok: false, reason: "links" };
  // Only where the default has one: never in email subjects, buttons or labels.
  if (/[\r\n]/.test(value) && !entry.default.includes("\n")) return { ok: false, reason: "line_breaks" };
  if (value.length > entry.max) return { ok: false, reason: "too_long" };
  const want = [...entry.placeholders].sort();
  const got = placeholdersIn(value);
  if (got.length !== want.length || got.some((p, i) => p !== want[i])) return { ok: false, reason: "placeholders" };
  return { ok: true };
}

export function resolve(entry: CopyEntry, overrides: Readonly<Record<string, string>>): string {
  return overrides[entry.key] ?? entry.default;
}

/** Replaces {name} with values.name. Placeholders without a value stay as they are. */
export function fill(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{([a-z][a-z0-9_]*)\}/g, (m, name: string) => values[name] ?? m);
}
