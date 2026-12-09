import { PALACES, type Palace } from "@astro/ziwei";

/**
 * The daily insight's "Lean on" lines (Daily pass, spec §5.3): the day running through a palace, 10–35 words. Kept
 * out of the library the app bundles, so only the server hands them out, and only to someone with a pass.
 * Override keys: "ziwei.day.<palace>.text".
 */
export const DAY_LEAN_ON: Record<"en" | "zh", Record<Palace, string>> = {
  en: {
    life: "Today is about you. Trust your own judgement, and spend your best energy on one thing that matters to you.",
    siblings: "Today favours peers and siblings: a call, a shared task, or a frank chat with an equal.",
    partner: "Today favours your closest bond. Make time for each other, even briefly, and say the kind thing out loud.",
    children: "Today favours children, students and creative work. Teach, play, or put an hour into your own project.",
    wealth: "Today favours practical money matters. Check accounts, follow up a payment, or plan a purchase calmly.",
    health: "Today favours rest and routine. Keep the pace gentle, eat well, and get to bed on time.",
    travel: "Today favours going out. Errands, short trips and meeting new people tend to go well.",
    friends: "Today favours friends and networks. Reach out, connect two people, or ask for a small favour.",
    career: "Today favours work. Pitch, persuade, finish a task, or reopen a stalled conversation.",
    home: "Today favours home. Tidy up, fix something small, or spend unhurried time with family.",
    inner: "Today favours your inner life. Do something you enjoy for its own sake, and give your mind some quiet.",
    parents: "Today favours seniors and mentors. Ask for advice, sort out paperwork, or check in with a parent."
  },
  zh: {
    life: "今天的主角是你。相信自己的判断，把最好的精力用在一件对你重要的事上。",
    siblings: "今天有利于同辈和兄弟姐妹：打个电话、一起做件事，或和平辈坦诚聊聊。",
    partner: "今天有利于最亲密的关系。哪怕只有一会儿，也为彼此留出时间，把体贴的话说出口。",
    children: "今天有利于孩子、学生和创作。教一教、玩一玩，或给自己的作品一个小时。",
    wealth: "今天有利于处理实际的钱财事务。核对账目、追一笔款项，或冷静地规划一项支出。",
    health: "今天有利于休息与规律作息。放慢步调，好好吃饭，按时上床睡觉。",
    travel: "今天有利于外出。办事、短途出行和认识新朋友，多半都会顺利。",
    friends: "今天有利于朋友和人脉。主动联系、帮两个人牵线，或请人帮个小忙。",
    career: "今天有利于工作。提出方案、说服别人、完成一项任务，或重启一段停滞的沟通。",
    home: "今天有利于家。整理一下、修好一个小东西，或和家人从容地相处。",
    inner: "今天有利于你的内心。做一件纯粹因为喜欢而做的事，也给心一些安静。",
    parents: "今天有利于长辈和导师。请教意见、处理文件手续，或问候一下父母。"
  }
};

/** The lines in a language with the owner's published overrides applied. */
export function dayLeanOnWith(locale: "en" | "zh", overrides: Readonly<Record<string, string>> = {}): Record<Palace, string> {
  return Object.fromEntries(PALACES.map((p) => [p, overrides[`ziwei.day.${p}.text`] ?? DAY_LEAN_ON[locale][p]])) as Record<Palace, string>;
}
