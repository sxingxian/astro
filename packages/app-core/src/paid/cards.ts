import { cardName, getCard, isMarseille, mfHasTitle, mfTitleKey, oracleCard, oracleName, type CardDeck } from "@astro/cards";
import { catalogue, defaultFor } from "@astro/copy";
import { zh } from "@astro/copy/zh";
import { eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { SEASON_POSITIONS, SPREAD_POSITIONS, seasonOf, type SeasonKind } from "@astro/draw";
import { applyOverrides, pairText } from "@astro/meanings";
import { marseilleMeaningIn } from "@astro/meanings/marseille/zh";
import { applyOracleOverrides } from "@astro/meanings/oracle";
import { oracleMeaningIn } from "@astro/meanings/oracle/zh";
import { meaningIn } from "@astro/meanings/zh";
import { liveSnapshot } from "../copy";
import type { GuidanceJson } from "../draw/guidance";
import type { DrawnForPrompt, GuidanceForPrompt } from "./prompts";

/** A meaning's short summary ends with a full stop before the longer text follows it. */
const sentence = (s: string, locale: "en" | "zh") =>
  locale === "zh" ? (/[。！？]$/.test(s.trim()) ? s.trim() : `${s.trim()}。`) : /[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;

/**
 * The cards picked for a reading, with Astro's published meaning for each in the reading's language (as the reading
 * page shows them). In Chinese each card also carries its English name, so the checkers can match it either way.
 */
export async function drawnCards(db: AnyDb, sessionId: string, spread: "one" | "three" | "celtic", locale: "en" | "zh" = "en"): Promise<DrawnForPrompt[]> {
  const [decks, overrides, session] = await Promise.all([
    db.select({ stage: schema.drawDeck.stage, order: schema.drawDeck.order, orientations: schema.drawDeck.orientations, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, sessionId)),
    // Always the newest published meanings (one small read per step): a publish applies to the next step at once.
    liveSnapshot(db, "meanings", false, locale),
    // A seasonal spread is priced as Three pairs but its cards are one deck's, one per season position.
    db.select({ season: schema.drawSession.season, deck: schema.drawSession.deck, upright: sql<boolean | null>`(select not u.read_reversed from "user" u where u.id = ${schema.drawSession.userId})` }).from(schema.drawSession).where(eq(schema.drawSession.id, sessionId))
  ]);
  const picked = (stage: string) => {
    const d = decks.find((x) => x.stage === stage);
    // The person reads every card upright (professional reader plan, Part 5): the writer and readers do too.
    return (d?.picks ?? []).map((p) => ({ cardId: d!.order[p]!, reversed: !session[0]?.upright && d!.orientations[p] === "reversed" }));
  };
  // An oracle reading (spec 2026-12-20 §11): Astro Oracle cards in their positions, or cards typed from the person's own oracle deck.
  if (session[0]?.deck === "astro_oracle") {
    const cards = picked("oracle");
    return cards.map((c, i) => {
      const m = applyOracleOverrides(oracleMeaningIn(c.cardId, locale), overrides);
      const position = cards.length > 1 ? ORACLE_POSITIONS[i]! : null;
      return {
        position: position ?? "single",
        role: "card" as const,
        label: position ? ORACLE_POSITION_NAMES[position] : "The card",
        cardId: c.cardId,
        name: oracleName(c.cardId, locale),
        ...(locale === "zh" ? { alias: oracleCard(c.cardId).name } : {}),
        orientation: "upright" as const,
        meaning: m.message,
        oracle: "astro" as const
      };
    });
  }
  if (session[0]?.deck === "own_oracle") {
    const typed = await db.select({ position: schema.ownOracleCard.position, name: schema.ownOracleCard.cardName, message: schema.ownOracleCard.message }).from(schema.ownOracleCard).where(eq(schema.ownOracleCard.sessionId, sessionId)).orderBy(schema.ownOracleCard.position);
    return typed.map((c) => ({ position: "single" as const, role: "card" as const, label: `Card ${c.position}`, cardId: `own:${c.position}`, name: c.name, orientation: "upright" as const, meaning: c.message ?? "", oracle: "own" as const }));
  }
  // Both Marseille decks use Astro Marseille's meanings (with their "marseille." overrides); Astro's own deck keeps Astro's.
  const deck: CardDeck = session[0]?.deck ?? "astro";
  const marseille = isMarseille(deck);
  const meaningOf = (id: string) => (marseille ? applyOverrides(marseilleMeaningIn(id, locale), overrides, "marseille.") : applyOverrides(meaningIn(id, locale), overrides));
  // A Marseille draw also gives each card its French title (as published in the portal), so it can be named either way.
  const titles = marseille ? await liveSnapshot(db, "app", true, locale) : {};
  // Only a logged Medieval Feathers draw is described as drawn from that physical deck.
  const mf = deck === "medieval_feathers";
  const titleOf = (id: string) => {
    if (!marseille || !mfHasTitle(id)) return null;
    const key = mfTitleKey(id) as keyof typeof catalogue;
    return titles[key] ?? defaultFor(catalogue[key], locale, zh);
  };
  const named = (id: string) => {
    const name = cardName(id, locale);
    const title = titleOf(id);
    const alias = [locale === "zh" ? getCard(id).name : null, title !== name ? title : null].filter(Boolean).join(" · ");
    return { name, ...(alias ? { alias } : {}), ...(mf ? { fromDeck: "medieval_feathers" as const } : {}) };
  };
  const orientation = (rev: boolean) => (rev ? "reversed" : "upright") as "upright" | "reversed";
  const season = session[0]?.season ? seasonOf(session[0].season) : null;
  if (season) {
    const positions = SEASON_POSITIONS[season];
    return picked("single").slice(0, positions.length).map((c, i) => {
      const m = meaningOf(c.cardId);
      const side = c.reversed ? m.reversed : m.upright;
      const position = positions[i]!;
      return { position, role: "card" as const, label: `${SEASON_NAMES[season]} · ${POSITION_NAMES[position]}`, cardId: c.cardId, ...named(c.cardId), orientation: orientation(c.reversed), meaning: [sentence(side.summary, locale), ...side.body].join(locale === "zh" ? "" : " ") };
    });
  }
  // The Celtic Cross (professional reader plan, Part 5): one card per position, read with its position's meaning.
  if (spread === "celtic") {
    return picked("single").slice(0, SPREAD_POSITIONS.celtic.length).map((c, i) => {
      const m = meaningOf(c.cardId);
      const side = c.reversed ? m.reversed : m.upright;
      const position = SPREAD_POSITIONS.celtic[i]!;
      return { position, role: "card" as const, label: `Celtic Cross · ${i + 1}. ${CELTIC_NAMES[position]}`, cardId: c.cardId, ...named(c.cardId), orientation: orientation(c.reversed), meaning: [sentence(side.summary, locale), ...side.body].join(locale === "zh" ? "" : " ") };
    });
  }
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

/** Oracle three's positions, with the line the reading shows under each (the writer is told both). */
const ORACLE_POSITIONS = ["keep", "release", "embrace"] as const;
const ORACLE_POSITION_NAMES: Record<(typeof ORACLE_POSITIONS)[number], string> = {
  keep: "Keep (what is already serving you)",
  release: "Release (what you're ready to put down)",
  embrace: "Embrace (what wants more room)"
};

/** The writer's names for seasonal spreads and positions (prompts are in English; the reading is in its language). */
const SEASON_NAMES: Record<SeasonKind, string> = {
  lny: "Lunar New Year spread (the year ahead, season by season)",
  mid_autumn: "Mid-Autumn spread",
  new_year: "New Year's Eve spread",
  birthday: "Birthday spread"
};
const POSITION_NAMES: Record<(typeof SEASON_POSITIONS)[SeasonKind][number], string> = {
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
  winter: "Winter",
  fullness: "What has come to fullness",
  let_go: "What to let go of",
  gather: "Who to gather close",
  behind: "The year behind",
  carry: "What to carry forward",
  ahead: "The year ahead",
  leaving: "The year you're leaving",
  gift: "Your gift this year",
  lesson: "Your lesson this year"
};

/** True when a draw was logged from the person's own deck (the writer is told so). */
export async function isOwnDeck(db: AnyDb, sessionId: string | null): Promise<boolean> {
  if (!sessionId) return false;
  const [row] = await db.select({ kind: schema.drawSession.kind }).from(schema.drawSession).where(eq(schema.drawSession.id, sessionId));
  return row?.kind === "own";
}

/**
 * A paid reading's guidance card for the prompts: the paid reading's own (AI readings and real readers), or the one
 * logged with an own-deck draw. Null when there is none, it isn't drawn yet, or a reader hasn't set its role.
 */
export async function drawnGuidance(db: AnyDb, readingId: string, sessionId: string | null, locale: "en" | "zh" = "en"): Promise<GuidanceForPrompt | null> {
  const rows = rowsOf<{ g: GuidanceJson | string }>(
    await db.execute(sql`select to_json(g) as g from guidance_card g where g.paid_reading_id = ${readingId}::uuid or (${sessionId}::uuid is not null and g.session_id = ${sessionId}::uuid) limit 1`)
  );
  const raw = rows[0]?.g;
  const g: GuidanceJson | null = typeof raw === "string" ? (JSON.parse(raw) as GuidanceJson) : (raw ?? null);
  if (!g?.role) return null;
  if (g.source === "own_deck") return { role: g.role === "theme" ? "theme" : "advice", typed: { deckName: g.deck_name, cardName: g.card_name ?? "", message: g.message } };
  if (g.pick === null || !g.order) return null;
  // Both: the reading waits for the second card, so a missing Advice card means it isn't drawn yet.
  if (g.role === "both" && (g.advice_pick === null || g.advice_pick === undefined)) return null;
  const overrides = await liveSnapshot(db, "meanings", false, locale);
  const card = (id: string, role: "theme" | "advice"): GuidanceForPrompt => {
    const m = applyOracleOverrides(oracleMeaningIn(id, locale), overrides);
    return { role, name: oracleName(id, locale), ...(locale === "zh" ? { alias: oracleCard(id).name } : {}), meaning: `${m.message} ${role === "theme" ? m.asTheme : m.asAdvice}` };
  };
  if (g.role === "both") return { ...card(g.order[g.pick]!, "theme"), then: card(g.order[g.advice_pick!]!, "advice") };
  return card(g.order[g.pick]!, g.role);
}

/** The Celtic Cross's positions as the writer is told them: the cross (1–6), then the staff (7–10). */
const CELTIC_NAMES: Record<(typeof SPREAD_POSITIONS.celtic)[number], string> = {
  heart: "the heart of the matter",
  crossing: "what crosses it (the challenge)",
  root: "the root, beneath it",
  past: "what is passing, behind",
  crown: "what is aimed for, above",
  next: "what comes next, ahead",
  self: "the person, how they meet it",
  around: "the people and surroundings",
  hopes: "hopes and fears",
  outcome: "where things could go"
};
