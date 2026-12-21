import { isOracleCard, ORACLE_IDS } from "@astro/cards";
import { moons } from "./moons";
import { orbits } from "./orbits";
import { stars } from "./stars";
import { suns } from "./suns";
import { ORACLE_LINES } from "./reflect";
import type { OracleMeaning } from "./types";

export type { OracleMeaning } from "./types";

/**
 * Astro Oracle's meanings (spec 2026-12-09 §5.2): a separate entry (`@astro/meanings/oracle`) so readings without a
 * guidance card never load it. Overrides use the keys "oracle.<cardId>.<field>".
 */
export const oracleMeanings: readonly OracleMeaning[] = [...suns, ...moons, ...stars, ...orbits].map((m) => ({ ...m, ...ORACLE_LINES[m.cardId]! }));

const byId = new Map(oracleMeanings.map((m) => [m.cardId, m]));

export function oracleMeaning(cardId: string): OracleMeaning {
  const m = byId.get(cardId);
  if (!m || !isOracleCard(cardId)) throw new RangeError(`Unknown oracle card: ${cardId}`);
  return m;
}

/** The editable parts of an oracle meaning, as override keys "oracle.<cardId>.<field>". Keywords are comma separated. */
export const ORACLE_FIELDS = [
  { field: "keywords", label: "Keywords (three, comma separated)", max: 120 },
  { field: "message", label: "Message", max: 900 },
  { field: "as_theme", label: "As the theme", max: 240 },
  { field: "as_advice", label: "As the advice", max: 240 },
  { field: "affirmation", label: "Affirmation", max: 140 },
  { field: "reflect", label: "Question to sit with", max: 200 }
] as const;
export type OracleField = (typeof ORACLE_FIELDS)[number]["field"];
export const ORACLE_PREFIX = "oracle.";

/** The current text of one field, as the editor shows it. */
export function oracleFieldText(m: OracleMeaning, field: OracleField): string {
  switch (field) {
    case "keywords": return m.keywords.join(", ");
    case "message": return m.message;
    case "as_theme": return m.asTheme;
    case "as_advice": return m.asAdvice;
    case "affirmation": return m.affirmation;
    case "reflect": return m.reflect;
  }
}

/** Three keywords from an edited line; null unless it holds exactly three (comma or 、 separated). */
export function parseKeywords(text: string): readonly [string, string, string] | null {
  const parts = text.split(/[,，、]/).map((p) => p.trim()).filter(Boolean);
  return parts.length === 3 ? [parts[0]!, parts[1]!, parts[2]!] : null;
}

/** A meaning with published overrides applied (keys "oracle.<cardId>.<field>"). */
export function applyOracleOverrides(m: OracleMeaning, overrides: Readonly<Record<string, string>>): OracleMeaning {
  const o = (field: OracleField) => overrides[`${ORACLE_PREFIX}${m.cardId}.${field}`];
  const kw = o("keywords");
  return {
    ...m,
    keywords: (kw !== undefined ? parseKeywords(kw) : null) ?? m.keywords,
    message: o("message") ?? m.message,
    asTheme: o("as_theme") ?? m.asTheme,
    asAdvice: o("as_advice") ?? m.asAdvice,
    affirmation: o("affirmation") ?? m.affirmation,
    reflect: o("reflect") ?? m.reflect
  };
}

/** True when every one of the 52 cards has a meaning, in deck order. */
export const oracleComplete = (): boolean => oracleMeanings.length === ORACLE_IDS.length && oracleMeanings.every((m, i) => m.cardId === ORACLE_IDS[i]);
