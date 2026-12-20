/**
 * Astro Oracle: Astro's own 52-card oracle deck for the guidance card (spec 2026-12-09). Four sets of 13 named after
 * Astro's sky. Oracle cards are never tarot cards: their ids start with "oracle-", they're never in a tarot pool, and
 * `getCard()` doesn't know them. They are always read upright.
 */
export const ORACLE_SETS = ["suns", "moons", "stars", "orbits"] as const;
export type OracleSet = (typeof ORACLE_SETS)[number];

export interface OracleCard {
  id: string;
  set: OracleSet;
  /** 1–52, in deck order: Suns, Moons, Stars, Orbits. */
  number: number;
  name: string;
  nameZh: string;
}

// [English, 中文] per set, in deck order.
const NAMES: Record<OracleSet, ReadonlyArray<readonly [string, string]>> = {
  suns: [["Courage", "勇气"], ["Joy", "喜悦"], ["Voice", "发声"], ["Play", "玩乐"], ["Focus", "专注"], ["Warmth", "温暖"], ["Begin", "开始"], ["Vitality", "活力"], ["Confidence", "自信"], ["Generosity", "慷慨"], ["Boldness", "大胆"], ["Celebrate", "庆祝"], ["Effort", "努力"]],
  moons: [["Rest", "休息"], ["Release", "释放"], ["Intuition", "直觉"], ["Tenderness", "温柔"], ["Patience", "耐心"], ["Dream", "梦"], ["Tides", "潮汐"], ["Reflection", "反思"], ["Softness", "柔软"], ["Mystery", "奥秘"], ["Renewal", "更新"], ["Stillness", "宁静"], ["Comfort", "慰藉"]],
  stars: [["Hope", "希望"], ["Wish", "心愿"], ["Vision", "远见"], ["Wonder", "惊奇"], ["Purpose", "使命"], ["Clarity", "清晰"], ["Inspiration", "灵感"], ["Faith", "信念"], ["Becoming", "成为"], ["Possibility", "可能"], ["Calling", "召唤"], ["Horizon", "地平线"], ["Curiosity", "好奇"]],
  orbits: [["Connection", "连结"], ["Boundaries", "界限"], ["Belonging", "归属"], ["Forgiveness", "宽恕"], ["Balance", "平衡"], ["Trust", "信任"], ["Gratitude", "感恩"], ["Kinship", "亲情"], ["Listening", "倾听"], ["Return", "回归"], ["Exchange", "交换"], ["Devotion", "奉献"], ["Home", "家"]]
};

export const oracleCards: readonly OracleCard[] = ORACLE_SETS.flatMap((set, s) =>
  NAMES[set].map(([name, nameZh], i) => ({ id: `oracle-${name.toLowerCase()}`, set, number: s * 13 + i + 1, name, nameZh }))
);

/** The 52 ids in deck order: what a sealed guidance shuffle starts from. */
export const ORACLE_IDS: readonly string[] = oracleCards.map((c) => c.id);

const byId = new Map(oracleCards.map((c) => [c.id, c]));

export const isOracleCard = (id: string): boolean => byId.has(id);

/** An oracle card; throws for anything that isn't one of the 52. */
export function oracleCard(id: string): OracleCard {
  const card = byId.get(id);
  if (!card) throw new RangeError(`Unknown oracle card: ${id}`);
  return card;
}

/** An oracle card's name in a language: "Patience", or "耐心". */
export const oracleName = (id: string, locale: "en" | "zh" = "en"): string => (locale === "zh" ? oracleCard(id).nameZh : oracleCard(id).name);

/** A guidance card's role in a reading: drawn first and read through (theme), or drawn last as what to do (advice). */
export const GUIDANCE_ROLES = ["theme", "advice"] as const;
export type GuidanceRole = (typeof GUIDANCE_ROLES)[number];
/** The person's choice before a draw: a role, or no guidance card. */
/** How a guidance card is sealed: one card in a role, or Both (spec 2026-12-20 §6): a Theme card and an Advice card from one shuffle. */
export const GUIDANCE_SEALS = ["theme", "advice", "both"] as const;
export type GuidanceSeal = (typeof GUIDANCE_SEALS)[number];
export const GUIDANCE_CHOICES = ["theme", "advice", "both", "none"] as const;
export type GuidanceChoice = (typeof GUIDANCE_CHOICES)[number];
