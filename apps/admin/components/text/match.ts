/**
 * "Find a line" (owner, 1 Dec): paste a wrong phrase seen in the app, or type English words or a line's key.
 * NFKC-folded and case-insensitive, so full-width letters, digits and punctuation match their usual forms.
 */
export const fold = (s: string) => s.normalize("NFKC").toLowerCase();

/** The folded text, and for each folded position the position it came from in the original. */
function folded(s: string): { text: string; from: number[] } {
  let text = "";
  const from: number[] = [];
  let i = 0;
  for (const ch of s) {
    const f = fold(ch); // "…" becomes "...": three folded positions, one original
    for (let k = 0; k < f.length; k++) from.push(i);
    text += f;
    i += ch.length;
  }
  from.push(i);
  return { text, from };
}

export type Match = { text: string; start: number; end: number };

/** The first text that contains the query, with the match's place in that text. */
export function firstMatch(texts: readonly (string | undefined | null)[], query: string): Match | null {
  const q = fold(query.trim());
  if (!q) return null;
  for (const t of texts) {
    if (!t) continue;
    const f = folded(t);
    const at = f.text.indexOf(q);
    if (at >= 0) return { text: t, start: f.from[at]!, end: f.from[at + q.length] ?? t.length };
  }
  return null;
}

