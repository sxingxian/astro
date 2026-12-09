/** One Astro Oracle card's meaning (spec 2026-12-09 §5.2): one message, and one line for each role. */
export interface OracleMeaning {
  cardId: string;
  keywords: readonly [string, string, string];
  /** Written to the person: 50–90 words in English, reflective, no promises. */
  message: string;
  /** One sentence: how it frames a reading when it's the theme. */
  asTheme: string;
  /** One sentence: what to do, when it's the advice. */
  asAdvice: string;
}

/** Builds a meaning from its parts, keyed by the card's name ("Patience" → "oracle-patience"). */
export const om = (name: string, keywords: readonly [string, string, string], message: string, asTheme: string, asAdvice: string): OracleMeaning => ({
  cardId: `oracle-${name.toLowerCase()}`,
  keywords,
  message,
  asTheme,
  asAdvice
});
