import type { SeasonPosition } from "@astro/draw";
import type { Draft } from "./replies";

/**
 * Prompts for the writer and the two checkers. They carry the question and the cards only, never who is asking.
 * Every card comes with Astro's own meaning for it, so the writer has nothing to invent.
 */
export type DrawnForPrompt = {
  position: "single" | "past" | "present" | "future" | SeasonPosition;
  role: "card" | "major" | "clarifier";
  /** A seasonal spread's card: the spread and the position, as the writer is told them ("Lunar New Year spread · Spring"). */
  label?: string;
  cardId: string;
  /** The card's name in the reading's language. */
  name: string;
  /** Other names it goes by, in brackets: its English name beside a Chinese one, and its Medieval Feathers title. */
  alias?: string;
  /** Set when the cards were drawn from a physical Medieval Feathers deck. */
  fromDeck?: "medieval_feathers";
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

const DRAFT_SHAPE = 'Reply with JSON only: {"paragraphs": ["…", "…"], "closing": "…"}. 1–6 short paragraphs (one per position for three pairs or a seasonal spread), then "closing": one gentle question for the person to sit with.';
const CHECK_SHAPE = 'Reply with JSON only: {"pass": true|false, "issues": ["…"]}. "issues" lists each problem in one short sentence; empty when it passes.';

const where = (c: DrawnForPrompt) => (c.label ?? (c.position === "single" ? "The card" : `${c.position[0]!.toUpperCase()}${c.position.slice(1)} · ${c.role === "major" ? "theme" : "clarifier"}`));
const cardLine = (c: DrawnForPrompt, withMeaning: boolean) => `- ${where(c)}: ${c.name}${c.alias ? ` (${c.alias})` : ""}, ${c.orientation}${withMeaning ? `. Astro's meaning: ${c.meaning}` : ""}`;
const cardList = (cards: DrawnForPrompt[], withMeaning: boolean) => cards.map((c) => cardLine(c, withMeaning)).join("\n");
const draftText = (d: Draft) => `${d.paragraphs.join("\n\n")}\n\nClosing question: ${d.closing}`;

export type Lang = "en" | "zh";
const IN_LANG: Record<Lang, string> = { en: "in British English", zh: "in Simplified Chinese (简体中文)" };
/** Extra instructions for a Chinese reading: the question may be in either language; the reading is always Chinese. */
const CHINESE_WRITING =
  "Write every word of the reading and the closing question in Simplified Chinese, even if the question is in English. Call each card by the Chinese name given (not the English name in brackets), and say 正位 or 逆位 for upright or reversed only where it helps.";
/** Told to both checkers of a Chinese reading. */
const CHINESE_CHECKING = "The reading is written in Simplified Chinese: cards appear under their Chinese names (English in brackets above), 正位 means upright and 逆位 reversed. Also fail it if any part of it isn't in Simplified Chinese.";

const writer = (lang: Lang) =>
  [
    `You write a short tarot reading for one person's question, ${IN_LANG[lang]}, warm and plain.`,
    ...(lang === "zh" ? [CHINESE_WRITING] : []),
    "Use only the cards listed, each in the orientation given, and only Astro's meaning given for each card. Don't add other cards or other meanings.",
    SAFETY_RULES,
    DRAFT_SHAPE
  ].join("\n\n");

/** Said to the writer when the person drew the cards themselves (Plan 5 Part 1). */
const OWN_DECK = "The person drew these cards themselves, from their own physical deck.";
/** Said to the writer and every checker when the cards came from a Medieval Feathers deck (owner call, spec §5.5). */
const MF_DECK =
  "The cards come from a Marseille-style deck (the Medieval Feathers Tarot) with pip minors; each card's deck title is in brackets and may be used as its name. Use only Astro's meaning for each card; don't use the deck's guidebook or any feather meanings.";
const deckLine = (cards: DrawnForPrompt[]) => (cards.some((c) => c.fromDeck === "medieval_feathers") ? `${MF_DECK}\n\n` : "");
/** The question line; an own-deck or seasonal reading may have none (7 Dec), and then reads the whole spread. */
const asked = (question: string) => (question.trim() ? `Question: ${question}` : "No question was asked: give a general reading of the spread as a whole.");
const drawn = (cards: DrawnForPrompt[], ownDeck: boolean) => `${deckLine(cards)}${ownDeck ? `${OWN_DECK}\n` : ""}Cards drawn:\n${cardList(cards, true)}`;

export function writerPrompt(question: string, cards: DrawnForPrompt[], ownDeck = false, lang: Lang = "en"): { system: string; user: string } {
  return { system: writer(lang), user: `${asked(question)}\n\n${drawn(cards, ownDeck)}` };
}

export function revisePrompt(question: string, cards: DrawnForPrompt[], draft: Draft, issues: string[], ownDeck = false, lang: Lang = "en"): { system: string; user: string } {
  return {
    system: writer(lang),
    user: `${asked(question)}\n\n${drawn(cards, ownDeck)}\n\nYour earlier draft:\n${draftText(draft)}\n\nTwo checkers found these problems. Write the reading again, fixing every one:\n${issues.map((i) => `- ${i}`).join("\n")}`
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
    user: `${asked(question)}\n\n${deckLine(cards)}Cards drawn:\n${cardList(cards, true)}\n\nReading:\n${draftText(reply)}${extra}`
  };
}

/** For a challenge, the checkers also get the original reading and fail one that only repeats it. */
const DIFFERS = "This reading is a second view of the same cards. Also fail it if it says essentially the same as the original reading below.";
const againstOriginal = (original?: Draft) => (original ? `\n\nOriginal reading:\n${draftText(original)}` : "");

export function checker1Prompt(cards: DrawnForPrompt[], draft: Draft, original?: Draft, lang: Lang = "en"): { system: string; user: string } {
  return {
    system: ["You check a tarot reading against the cards that were drawn.", "Fail it if it names any card that isn't listed, leaves out a listed card, or gives a card the wrong orientation (upright or reversed).", ...(lang === "zh" ? [CHINESE_CHECKING] : []), ...(original ? [DIFFERS] : []), CHECK_SHAPE].join("\n\n"),
    user: `${deckLine(cards)}Cards drawn:\n${cardList(cards, false)}\n\nReading:\n${draftText(draft)}${againstOriginal(original)}`
  };
}

export function checker2Prompt(cards: DrawnForPrompt[], draft: Draft, original?: Draft, lang: Lang = "en"): { system: string; user: string } {
  return {
    system: ["You check a tarot reading against Astro's card meanings and its safety rules.", "Fail it if it gives a card a meaning that contradicts or goes beyond Astro's meaning, or breaks any safety rule.", ...(lang === "zh" ? [CHINESE_CHECKING] : []), ...(original ? [DIFFERS] : []), SAFETY_RULES, CHECK_SHAPE].join("\n\n"),
    user: `${deckLine(cards)}Cards and Astro's meanings:\n${cardList(cards, true)}\n\nReading:\n${draftText(draft)}${againstOriginal(original)}`
  };
}

/**
 * "Challenge this reading" (Plan 5 Part 3): the strongest honest other way to read the same cards. Same cards, same
 * meanings, same safety rules; a real alternative, not a contradiction for its own sake.
 */
const challenger = (lang: Lang) =>
  [
    `You write a second, different tarot reading of cards that have already been read once, ${IN_LANG[lang]}, warm and plain.`,
    ...(lang === "zh" ? [CHINESE_WRITING] : []),
    "Give the strongest honest alternative reading of the same cards for the same question: a real other way to see them, not a contradiction for its own sake. Don't mention or criticise the first reading.",
    "Use only the cards listed, each in the orientation given, and only Astro's meaning given for each card. Don't add other cards or other meanings.",
    SAFETY_RULES,
    DRAFT_SHAPE
  ].join("\n\n");

export function challengePrompt(question: string, cards: DrawnForPrompt[], original: Draft, ownDeck = false, lang: Lang = "en"): { system: string; user: string } {
  return { system: challenger(lang), user: `${asked(question)}\n\n${drawn(cards, ownDeck)}\n\nThe first reading:\n${draftText(original)}` };
}

export function challengeRevisePrompt(question: string, cards: DrawnForPrompt[], original: Draft, draft: Draft, issues: string[], ownDeck = false, lang: Lang = "en"): { system: string; user: string } {
  return {
    system: challenger(lang),
    user: `${challengePrompt(question, cards, original, ownDeck, lang).user}\n\nYour earlier draft:\n${draftText(draft)}\n\nTwo checkers found these problems. Write it again, fixing every one:\n${issues.map((i) => `- ${i}`).join("\n")}`
  };
}
