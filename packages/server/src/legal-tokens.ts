import type { Doc } from "@astro/copy";

/** Business details the legal pages may use, written `{business_name}` in a page's text. Filled from the portal. */
export const TOKENS = ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email", "support_email", "effective_date"] as const;
export type Token = (typeof TOKENS)[number];
export type TokenValues = Record<Token, string>;

const WORD = /\{([a-z_]+)\}/g;
const isToken = (w: string): w is Token => (TOKENS as readonly string[]).includes(w);

type Run = { t: "text"; text: string };
const mapRuns = (doc: Doc, f: (text: string) => string): Doc => ({
  ...doc,
  blocks: doc.blocks.map((b) => {
    if ("c" in b) return { ...b, c: b.c.map((r: Run) => ({ ...r, text: f(r.text) })) };
    if ("items" in b) return { ...b, items: b.items.map((item: Run[]) => item.map((r) => ({ ...r, text: f(r.text) }))) };
    return b;
  })
}) as Doc;

/** The page with each `{token}` in its text replaced; an empty detail shows "[not set]". Other `{words}` stay as typed. */
export function fillTokens(doc: Doc, values: TokenValues): Doc {
  return mapRuns(doc, (text) => text.replace(WORD, (whole, w: string) => (isToken(w) ? values[w].trim() || "[not set]" : whole)));
}

/** The details a page uses that are still empty, in the order of TOKENS. */
export function missingTokens(doc: Doc, values: TokenValues): Token[] {
  const used = new Set<Token>();
  mapRuns(doc, (text) => {
    for (const m of text.matchAll(WORD)) if (isToken(m[1]!)) used.add(m[1]);
    return text;
  });
  return TOKENS.filter((t) => used.has(t) && !values[t].trim());
}
