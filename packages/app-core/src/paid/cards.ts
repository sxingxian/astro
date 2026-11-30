import { getCard } from "@astro/cards";
import { eq, schema, type AnyDb } from "@astro/db";
import { applyOverrides, getMeaning, pairText } from "@astro/meanings";
import { liveSnapshot } from "../copy";
import type { DrawnForPrompt } from "./prompts";

/** The cards picked for a reading, with Astro's published meaning for each (as the reading page shows them). */
/** A meaning's short summary ends with a full stop before the longer text follows it. */
const sentence = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

export async function drawnCards(db: AnyDb, sessionId: string, spread: "one" | "three"): Promise<DrawnForPrompt[]> {
  const [decks, overrides] = await Promise.all([
    db.select({ stage: schema.drawDeck.stage, order: schema.drawDeck.order, orientations: schema.drawDeck.orientations, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, sessionId)),
    // Always the newest published meanings (one small read per step): a publish applies to the next step at once.
    liveSnapshot(db, "meanings", false)
  ]);
  const picked = (stage: string) => {
    const d = decks.find((x) => x.stage === stage);
    return (d?.picks ?? []).map((p) => ({ cardId: d!.order[p]!, reversed: d!.orientations[p] === "reversed" }));
  };
  const meaningOf = (id: string) => applyOverrides(getMeaning(id), overrides);
  const orientation = (rev: boolean) => (rev ? "reversed" : "upright") as "upright" | "reversed";
  if (spread === "one") {
    return picked("single").map((c) => {
      const m = meaningOf(c.cardId);
      const side = c.reversed ? m.reversed : m.upright;
      return { position: "single", role: "card", cardId: c.cardId, name: getCard(c.cardId).name, orientation: orientation(c.reversed), meaning: [sentence(side.summary), ...side.body].join(" ") };
    });
  }
  const majors = picked("majors");
  const minors = picked("minors");
  const positions = ["past", "present", "future"] as const;
  return positions.flatMap((position, i) => {
    const mj = majors[i];
    const mn = minors[i];
    if (!mj || !mn) return [];
    const pair = pairText({ meaning: meaningOf(mj.cardId), name: getCard(mj.cardId).name, reversed: mj.reversed }, { meaning: meaningOf(mn.cardId), name: getCard(mn.cardId).name, reversed: mn.reversed }, position);
    return [
      { position, role: "major" as const, cardId: mj.cardId, name: getCard(mj.cardId).name, orientation: orientation(mj.reversed), meaning: pair.theme },
      { position, role: "clarifier" as const, cardId: mn.cardId, name: getCard(mn.cardId).name, orientation: orientation(mn.reversed), meaning: pair.clarifier }
    ];
  });
}

/** True when a draw was logged from the person's own deck (the writer is told so). */
export async function isOwnDeck(db: AnyDb, sessionId: string | null): Promise<boolean> {
  if (!sessionId) return false;
  const [row] = await db.select({ kind: schema.drawSession.kind }).from(schema.drawSession).where(eq(schema.drawSession.id, sessionId));
  return row?.kind === "own";
}
