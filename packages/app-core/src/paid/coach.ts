/**
 * The question coach (professional reader plan, Part 2, board 7). Cards read best on open questions about what is in
 * the asker's own hands, so a question that asks for a yes or no, for timing, or for what someone else thinks gets a
 * gentle suggestion. It never blocks: the person can keep their words. The paid writer is told the same, so it
 * reflects rather than answering yes or no.
 */
export type CoachKind = "other" | "when" | "closed";

const OTHER_EN = /\b(he|she|they|my (ex|partner|boyfriend|girlfriend|husband|wife|crush|boss|friend|mum|mom|dad))\s+((does|do|did|really|still|ever|even|actually|secretly|truly|will|would|is|are)\s+)?(think|thinks|feel|feels|want|wants|love|loves|like|likes|miss|misses|come back|comes back|text|call|cheat|cheating|return|care|cares)\b/i;
const WHEN_EN = /^\s*(when|how long|how soon|what (day|month|year|date))\b/i;
const CLOSED_EN = /^\s*(will|would|should|shall|is|are|am|was|does|do|did|can|could|has|have|must)\b/i;
const OTHER_ZH = /(他|她|他们|对方|前任|伴侣|男朋友|女朋友|老公|老婆|老板)[^？?。！]*(想|在想|喜欢|爱|会回来|回来|联系|想念|在乎|出轨)/;
const WHEN_ZH = /(什么时候|何时|多久|哪一天|哪个月|哪一年)/;
const CLOSED_ZH = /(会不会|能不能|该不该|是不是|要不要|有没有|可不可以|吗[？?]?\s*$)/;

/** What kind of question needs a suggestion, or null when it's already open. Someone else first, then timing. */
export function coachQuestion(question: string): CoachKind | null {
  const q = question.trim();
  if (q.length < 6) return null;
  if (OTHER_EN.test(q) || OTHER_ZH.test(q)) return "other";
  if (WHEN_EN.test(q) || WHEN_ZH.test(q)) return "when";
  if (CLOSED_EN.test(q) || CLOSED_ZH.test(q)) return "closed";
  return null;
}

/** Told to the paid writer, after the question, when the coach would have suggested an open version. */
export const COACH_NOTE: Record<CoachKind, string> = {
  other: "The question asks about what someone else thinks, feels or will do. Don't say what another person thinks, feels or will do; read what is in the asker's own hands.",
  when: "The question asks when. Don't give dates or timing; read what the asker can do now.",
  closed: "The question asks for a yes or a no. Don't answer yes or no; read what would help the asker decide or move forward."
};
