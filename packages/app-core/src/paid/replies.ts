/** What the AI services send back for a paid reading, checked before anything uses it. */
export type Draft = { paragraphs: string[]; closing: string };
export type Check = { pass: boolean; issues: string[] };

/** Characters in a whole draft: a one-card reading, a three-pair one (and Zi Wei's decade, year and question), a whole Zi Wei chart. */
const LIMIT = { one: 2_000, three: 4_000, chart: 6_000, celtic: 6_000 } as const;

/**
 * The JSON inside a reply, with a surrounding Markdown code fence removed. Smaller models sometimes add a sentence
 * around it, so failing that, the text from the first "{" to the last "}" is tried.
 */
function jsonOf(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  for (const candidate of [t, t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next
    }
  }
  return null;
}

const str = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** A writer's draft, a declined question, or null when the reply isn't usable (counts as a failed try). */
export function parseDraft(text: string, spread: keyof typeof LIMIT): Draft | { declined: "unsafe_question" } | null {
  const j = jsonOf(text) as { paragraphs?: unknown; closing?: unknown; declined?: unknown } | null;
  if (!j || typeof j !== "object") return null;
  if (j.declined === "unsafe_question") return { declined: "unsafe_question" };
  const { paragraphs, closing } = j;
  if (!Array.isArray(paragraphs) || paragraphs.length < 1 || paragraphs.length > 7) return null;
  if (!paragraphs.every((p) => str(p, 1_200)) || !str(closing, 300)) return null;
  const total = (paragraphs as string[]).reduce((n, p) => n + p.length, 0) + closing.length;
  return total <= LIMIT[spread] ? { paragraphs: paragraphs as string[], closing } : null;
}

/** A checker's verdict, or null when the reply isn't usable. */
export function parseCheck(text: string): Check | null {
  const j = jsonOf(text) as { pass?: unknown; issues?: unknown } | null;
  if (!j || typeof j !== "object" || typeof j.pass !== "boolean") return null;
  const issues = Array.isArray(j.issues) ? j.issues.filter((i): i is string => typeof i === "string").slice(0, 10).map((i) => i.slice(0, 300)) : [];
  return { pass: j.pass, issues };
}
