import type { Suit } from "./types";

/**
 * Card names and keywords in Simplified Chinese, using the usual names (愚者, 魔术师, 圣杯王牌…). Small enough to
 * ship with the English, so names never wait on a download.
 */
const majorNames = ["愚者", "魔术师", "女祭司", "皇后", "皇帝", "教皇", "恋人", "战车", "力量", "隐士", "命运之轮", "正义", "倒吊人", "死神", "节制", "恶魔", "高塔", "星星", "月亮", "太阳", "审判", "世界"];
const majorKeywords: Array<[string, string, string]> = [
  ["开始", "信任", "跃出"], ["技能", "专注", "意志"], ["直觉", "静定", "奥秘"], ["丰盛", "滋养", "创造"],
  ["秩序", "权威", "稳定"], ["传统", "学习", "归属"], ["结合", "选择", "价值"], ["动力", "方向", "决心"],
  ["勇气", "耐心", "温柔"], ["独处", "洞见", "指引"], ["循环", "变化", "时机"], ["公平", "真相", "担当"],
  ["暂停", "臣服", "视角"], ["结束", "放下", "新生"], ["平衡", "节度", "疗愈"], ["执着", "诱惑", "阴影"],
  ["剧变", "揭示", "突破"], ["希望", "复苏", "指引"], ["梦境", "不确定", "本能"], ["喜悦", "清晰", "活力"],
  ["觉醒", "清算", "召唤"], ["圆满", "完整", "抵达"]
];
const majorIds = ["the-fool", "the-magician", "the-high-priestess", "the-empress", "the-emperor", "the-hierophant", "the-lovers", "the-chariot", "strength", "the-hermit", "wheel-of-fortune", "justice", "the-hanged-man", "death", "temperance", "the-devil", "the-tower", "the-star", "the-moon", "the-sun", "judgement", "the-world"];

const rankIds = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "page", "knight", "queen", "king"];
const ranks = ["王牌", "二", "三", "四", "五", "六", "七", "八", "九", "十", "侍从", "骑士", "王后", "国王"];
const suits: Record<Suit, string> = { wands: "权杖", cups: "圣杯", swords: "宝剑", pentacles: "星币" };
const minorKeywords: Record<Suit, Array<[string, string, string]>> = {
  wands: [
    ["火花", "灵感", "潜能"], ["规划", "愿景", "抉择"], ["扩展", "远见", "势头"], ["庆祝", "家", "和谐"],
    ["摩擦", "竞争", "能量"], ["认可", "进展", "自信"], ["防守", "信念", "坚持立场"], ["速度", "行动", "消息"],
    ["韧性", "坚持", "界限"], ["重担", "责任", "超负荷"], ["好奇", "热情", "发现"], ["冒险", "激情", "急躁"],
    ["温暖", "决心", "魅力"], ["领导", "愿景", "果敢"]
  ],
  cups: [
    ["敞开", "爱", "感受"], ["伙伴", "连结", "相互"], ["友谊", "喜悦", "社群"], ["淡漠", "反思", "退缩"],
    ["失去", "遗憾", "悲伤"], ["怀旧", "纯真", "回忆"], ["幻想", "选项", "错觉"], ["离开", "追寻", "放下"],
    ["满足", "感恩", "心愿"], ["圆满", "家庭", "平和"], ["敏感", "惊奇", "讯息"], ["浪漫", "魅力", "理想"],
    ["慈悲", "共情", "平静"], ["稳重", "圆融", "关怀"]
  ],
  swords: [
    ["清晰", "突破", "真相"], ["僵局", "犹豫", "回避"], ["心痛", "哀伤", "坦诚"], ["休息", "恢复", "退隐"],
    ["冲突", "骄傲", "代价"], ["过渡", "转移", "风平浪静"], ["策略", "隐秘", "机巧"], ["束缚", "恐惧", "自我怀疑"],
    ["忧虑", "失眠", "焦虑"], ["结束", "精疲力竭", "底线"], ["警觉", "探究", "机智"], ["抱负", "冲劲", "直率"],
    ["独立", "洞察", "直接"], ["理性", "权威", "判断"]
  ],
  pentacles: [
    ["机会", "富足", "扎根"], ["兼顾", "适应", "优先次序"], ["团队", "手艺", "协作"], ["安全感", "掌控", "抓紧不放"],
    ["困顿", "孤立", "匮乏"], ["慷慨", "分享", "平衡"], ["耐心", "投入", "成长"], ["勤勉", "精通", "练习"],
    ["自立", "舒适", "回报"], ["传承", "财富", "根基"], ["学习", "抱负", "勤奋"], ["规律", "可靠", "方法"],
    ["务实", "滋养", "安适"], ["丰盛", "保障", "自律"]
  ]
};

export const zhCards: Readonly<Record<string, { name: string; keywords: readonly [string, string, string] }>> = Object.fromEntries([
  ...majorIds.map((id, i) => [id, { name: majorNames[i]!, keywords: majorKeywords[i]! }] as const),
  ["la-foundre", { name: "雷霆", keywords: ["洞见", "释放", "突变"] }] as const,
  ["le-consultant", { name: "问卜者", keywords: ["自我", "主动", "在场"] }] as const,
  ...(Object.keys(suits) as Suit[]).flatMap((suit) => rankIds.map((rank, i) => [`${rank}-of-${suit}`, { name: `${suits[suit]}${ranks[i]}`, keywords: minorKeywords[suit][i]! }] as const))
]);
