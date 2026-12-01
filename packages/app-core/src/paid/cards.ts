import { cardName, getCard } from "@astro/cards";
import { eq, schema, type AnyDb } from "@astro/db";
import { applyOverrides, pairText } from "@astro/meanings";
import { meaningIn } from "@astro/meanings/zh";
import { liveSnapshot } from "../copy";
import type { DrawnForPrompt } from "./prompts";

/** A meaning's short summary ends with a full stop before the longer text follows it. */
const sentence = (s: string, locale: "en" | "zh") =>
  locale === "zh" ? (/[。！？]$/.test(s.trim()) ? s.trim() : `${s.trim()}。`) : /[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;

/**
 * The cards picked for a reading, with Astro's published meaning for each in the reading's language (as the reading
 * page shows them). In Chinese each card also carries its English name, so the checkers can match it either way.
 */
export async function drawnCards(db: AnyDb, sessionId: string, spread: "one" | "three", locale: "en" | "zh" = "en"): Promise<DrawnForPrompt[]> {
  const [decks, overrides] = await Promise.all([
    db.select({ stage: schema.drawDeck.stage, order: schema.drawDeck.order, orientations: schema.drawDeck.orientations, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, sessionId)),
    // Always the newest published meanings (one small read per step): a publish applies to the next step at once.
    liveSnapshot(db, "meanings", false, locale)
  ]);
  const picked = (stage: string) => {
    const d = decks.find((x) => x.stage === stage);
    return (d?.picks ?? []).map((p) => ({ cardId: d!.order[p]!, reversed: d!.orientations[p] === "reversed" }));
  };
  const meaningOf = (id: string) => applyOverrides(meaningIn(id, locale), overrides);
  const named = (id: string) => ({ name: cardName(id, locale), ...(locale === "zh" ? { alias: getCard(id).name } : {}) });
  const orientation = (rev: boolean) => (rev ? "reversed" : "upright") as "upright" | "reversed";
  if (spread === "one") {
    return picked("single").map((c) => {
      const m = meaningOf(c.cardId);
      const side = c.reversed ? m.reversed : m.upright;
      return { position: "single", role: "card", cardId: c.cardId, ...named(c.cardId), orientation: orientation(c.reversed), meaning: [sentence(side.summary, locale), ...side.body].join(locale === "zh" ? "" : " ") };
    });
  }
  const majors = picked("majors");
  const minors = picked("minors");
  const positions = ["past", "present", "future"] as const;
  return positions.flatMap((position, i) => {
    const mj = majors[i];
    const mn = minors[i];
    if (!mj || !mn) return [];
    const pair = pairText({ meaning: meaningOf(mj.cardId), name: cardName(mj.cardId, locale), reversed: mj.reversed }, { meaning: meaningOf(mn.cardId), name: cardName(mn.cardId, locale), reversed: mn.reversed }, position, locale);
    return [
      { position, role: "major" as const, cardId: mj.cardId, ...named(mj.cardId), orientation: orientation(mj.reversed), meaning: pair.theme },
      { position, role: "clarifier" as const, cardId: mn.cardId, ...named(mn.cardId), orientation: orientation(mn.reversed), meaning: pair.clarifier }
    ];
  });
}

/** True when a draw was logged from the person's own deck (the writer is told so). */
export async function isOwnDeck(db: AnyDb, sessionId: string | null): Promise<boolean> {
  if (!sessionId) return false;
  const [row] = await db.select({ kind: schema.drawSession.kind }).from(schema.drawSession).where(eq(schema.drawSession.id, sessionId));
  return row?.kind === "own";
}
