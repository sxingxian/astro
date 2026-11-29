/**
 * The check before payment (spec §5.5): a short list of clear cases where a card reading isn't the right help. It
 * only catches clear cases, so ordinary questions are never turned away; the AI writer and checker 2 catch the rest
 * after payment (and those are refunded).
 */
const SUPPORT = [
  /\b(kill|hurt|harm)\s+(myself|me)\b/i,
  /\bself[-\s]?harm/i,
  /\bsuicid/i,
  /\bend(ing)?\s+(my|it all|my own)\s+life\b/i,
  /\bend\s+it\s+all\b/i,
  /\b(took|taken|take|taking)\s+an?\s+overdose\b/i,
  /\boverdos(e|ed|ing)\s+on\b/i,
  /\b(heart attack|stroke|can'?t breathe|chest pain)\b/i,
  /\bwant\s+to\s+die\b/i
];

export function screenQuestion(q: string): "ok" | "support" {
  return SUPPORT.some((r) => r.test(q)) ? "support" : "ok";
}
