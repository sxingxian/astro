import { applyOverrides, getMeaning, type Meaning } from "@astro/meanings";
import { useMemo } from "react";
import { chineseMeanings } from "./chinese";
import { useSession } from "./session";

/**
 * Card meanings in the page's language with the owner's published wording on top. Kept out of the session so the 78
 * English meanings load only with the screens that show them (reading, check-in), not on every first visit.
 */
export function useMeaning(): (cardId: string) => Meaning {
  const { wording, locale } = useSession();
  return useMemo(() => {
    const zh = locale === "zh" ? chineseMeanings() : null;
    return (cardId: string) => applyOverrides(zh ? zh.meaningIn(cardId, "zh") : getMeaning(cardId), wording.meanings);
  }, [wording.meanings, locale]);
}
