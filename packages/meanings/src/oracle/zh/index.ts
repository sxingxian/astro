import { isOracleCard } from "@astro/cards";
import { oracleMeaning } from "../index";
import type { OracleMeaning } from "../types";
import { ORACLE_LINES_ZH } from "./reflect";
import { moons } from "./moons";
import { orbits } from "./orbits";
import { stars } from "./stars";
import { suns } from "./suns";

/** Astro Oracle's meanings in Simplified Chinese (`@astro/meanings/oracle/zh`): same fields as its English. */
export const oracleZhMeanings: readonly OracleMeaning[] = [...suns, ...moons, ...stars, ...orbits].map((m) => ({ ...m, ...ORACLE_LINES_ZH[m.cardId]! }));

const byId = new Map(oracleZhMeanings.map((m) => [m.cardId, m]));

/** An oracle card's meaning in a language. */
export function oracleMeaningIn(cardId: string, locale: "en" | "zh"): OracleMeaning {
  if (locale === "en") return oracleMeaning(cardId);
  const m = byId.get(cardId);
  if (!m || !isOracleCard(cardId)) throw new RangeError(`Unknown oracle card: ${cardId}`);
  return m;
}
