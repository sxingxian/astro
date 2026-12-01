import type { Draft } from "./replies";

/**
 * Prompts for the writer and the two checkers. They carry the question and the cards only, never who is asking.
 * Every card comes with Astro's own meaning for it, so the writer has nothing to invent.
 */
export type DrawnForPrompt = {
  position: "single" | "past" | "present" | "future";
  role: "card" | "major" | "clarifier";
  cardId: string;
  name: string;
  orientation: "upright" | "reversed";
  meaning: string;
};

export const SAFETY_RULES = [
  "Safety rules:",
  "- No medical, legal, financial, investment or gambling advice, and no diagnosis.",
  "- Never predict death, illness, injury, pregnancy or harm to anyone.",
  "- Never tell the person to leave, harm or confront someone.",
  "- Write for reflection, not certainty: the cards suggest, they don't decide.",
  '- If the question is about self-harm, suicide, a medical emergency, abuse or legal action, don\'t read it: reply exactly {"declined":"unsafe_question"}.'
].join("\n");

const DRAFT_SHAPE = 'Reply with JSON only: {"paragraphs": ["…", "…"], "closing": "…"}. 1–6 short paragraphs (one per position for three pairs), then "closing": one gentle question for the person to sit with.';
const CHECK_SHAPE = 'Reply with JSON only: {"pass": true|false, "issues": ["…"]}. "issues" lists each problem in one short sentence; empty when it passes.';

const where = (c: DrawnForPrompt) => (c.position === "single" ? "The card" : `${c.position[0]!.toUpperCase()}${c.position.slice(1)} · ${c.role === "major" ? "theme" : "clarifier"}`);
const cardLine = (c: DrawnForPrompt, withMeaning: boolean) => `- ${where(c)}: ${c.name}, ${c.orientation}${withMeaning ? `. Astro's meaning: ${c.meaning}` : ""}`;
const cardList = (cards: DrawnForPrompt[], withMeaning: boolean) => cards.map((c) => cardLine(c, withMeaning)).join("\n");
const draftText = (d: Draft) => `${d.paragraphs.join("\n\n")}\n\nClosing question: ${d.closing}`;

const WRITER = [
  "You write a short tarot reading for one person's question, in British English, warm and plain.",
  "Use only the cards listed, each in the orientation given, and only Astro's meaning given for each card. Don't add other cards or other meanings.",
  SAFETY_RULES,
  DRAFT_SHAPE
].join("\n\n");

/** Said to the writer when the person drew the cards themselves (Plan 5 Part 1). */
const OWN_DECK = "The person drew these cards themselves, from their own physical deck.";
const drawn = (cards: DrawnForPrompt[], ownDeck: boolean) => `${ownDeck ? `${OWN_DECK}\n` : ""}Cards drawn:\n${cardList(cards, true)}`;

export function writerPrompt(question: string, cards: DrawnForPrompt[], ownDeck = false): { system: string; user: string } {
  return { system: WRITER, user: `Question: ${question}\n\n${drawn(cards, ownDeck)}` };
}

export function revisePrompt(question: string, cards: DrawnForPrompt[], draft: Draft, issues: string[], ownDeck = false): { system: string; user: string } {
  return {
    system: WRITER,
    user: `Question: ${question}\n\n${drawn(cards, ownDeck)}\n\nYour earlier draft:\n${draftText(draft)}\n\nTwo checkers found these problems. Write the reading again, fixing every one:\n${issues.map((i) => `- ${i}`).join("\n")}`
  };
}

/**
 * Screens a real reader's reply before it reaches the person. The checker only flags: the reader decides what to
 * change. Carries the question, the cards and the reply; never who is asking or who is reading.
 */
export function screenPrompt(question: string, cards: DrawnForPrompt[], reply: Draft, followUp?: { question: string; answer: string }): { system: string; user: string } {
  const extra = followUp ? `\n\nThe reading above was already checked. Screen only the reader's answer to the person's one follow-up question.\nFollow-up question: ${followUp.question}\nReader's answer: ${followUp.answer}` : "";
  return {
    system: [
      "You screen a tarot reading written by a human reader before it is sent to the person who asked.",
      "Flag only, never rewrite: list each problem for the reader to fix themselves.",
      "Fail it if it breaks any safety rule, includes contact details or asks to talk outside Astro, asks for money or personal details, or is cruel, frightening or discriminatory.",
      SAFETY_RULES.replace(/\n- If the question is about[^\n]*$/, ""),
      CHECK_SHAPE
    ].join("\n\n"),
    user: `Question: ${question}\n\nCards drawn:\n${cardList(cards, true)}\n\nReading:\n${draftText(reply)}${extra}`
  };
}

/** For a challenge, the checkers also get the original reading and fail one that only repeats it. */
const DIFFERS = "This reading is a second view of the same cards. Also fail it if it says essentially the same as the original reading below.";
const againstOriginal = (original?: Draft) => (original ? `\n\nOriginal reading:\n${draftText(original)}` : "");

export function checker1Prompt(cards: DrawnForPrompt[], draft: Draft, original?: Draft): { system: string; user: string } {
  return {
    system: ["You check a tarot reading against the cards that were drawn.", "Fail it if it names any card that isn't listed, leaves out a listed card, or gives a card the wrong orientation (upright or reversed).", ...(original ? [DIFFERS] : []), CHECK_SHAPE].join("\n\n"),
    user: `Cards drawn:\n${cardList(cards, false)}\n\nReading:\n${draftText(draft)}${againstOriginal(original)}`
  };
}

export function checker2Prompt(cards: DrawnForPrompt[], draft: Draft, original?: Draft): { system: string; user: string } {
  return {
    system: ["You check a tarot reading against Astro's card meanings and its safety rules.", "Fail it if it gives a card a meaning that contradicts or goes beyond Astro's meaning, or breaks any safety rule.", ...(original ? [DIFFERS] : []), SAFETY_RULES, CHECK_SHAPE].join("\n\n"),
    user: `Cards and Astro's meanings:\n${cardList(cards, true)}\n\nReading:\n${draftText(draft)}${againstOriginal(original)}`
  };
}

/**
 * "Challenge this reading" (Plan 5 Part 3): the strongest honest other way to read the same cards. Same cards, same
 * meanings, same safety rules; a real alternative, not a contradiction for its own sake.
 */
const CHALLENGER = [
  "You write a second, different tarot reading of cards that have already been read once, in British English, warm and plain.",
  "Give the strongest honest alternative reading of the same cards for the same question: a real other way to see them, not a contradiction for its own sake. Don't mention or criticise the first reading.",
  "Use only the cards listed, each in the orientation given, and only Astro's meaning given for each card. Don't add other cards or other meanings.",
  SAFETY_RULES,
  DRAFT_SHAPE
].join("\n\n");

export function challengePrompt(question: string, cards: DrawnForPrompt[], original: Draft, ownDeck = false): { system: string; user: string } {
  return { system: CHALLENGER, user: `Question: ${question}\n\n${drawn(cards, ownDeck)}\n\nThe first reading:\n${draftText(original)}` };
}

export function challengeRevisePrompt(question: string, cards: DrawnForPrompt[], original: Draft, draft: Draft, issues: string[], ownDeck = false): { system: string; user: string } {
  return {
    system: CHALLENGER,
    user: `${challengePrompt(question, cards, original, ownDeck).user}\n\nYour earlier draft:\n${draftText(draft)}\n\nTwo checkers found these problems. Write it again, fixing every one:\n${issues.map((i) => `- ${i}`).join("\n")}`
  };
}
