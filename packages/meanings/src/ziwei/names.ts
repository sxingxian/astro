import {
  BOSHI_ZH, BRANCH_ZH, BRIGHTNESS_ZH, BUREAU_ZH, CHANGSHENG_ZH, JIANGQIAN_ZH, MAIN_STARS, MINOR_STARS, MINOR_ZH, MOVING_ZH, MUTAGEN_ZH, PALACE_ZH,
  PATTERN_ZH, STAR_ZH, STEM_ZH, SUIQIAN_ZH, TEN_GOD_ZH,
  type AuxStar, type BoShi, type Branch, type Brightness, type Bureau, type ChangSheng, type JiangQian, type MainStar, type MinorStar, type MovingStar,
  type Mutagen, type Palace, type PatternKey, type Star, type Stem, type SuiQian, type TenGod
} from "@astro/ziwei";
import type { ZiweiLibrary } from "./types";

// Every name the chart shows, in one place (owner, 23 Dec 2026: "translate the Chinese wordings too when EN is
// selected"). 中文 gives the Chinese; English gives English names in the chart and English with pinyin in the
// palace sheet, for people learning Zi Wei. Nothing here is a reading: these are labels.

const BRANCH_EN: Record<Branch, string> = {
  zi: "Rat", chou: "Ox", yin: "Tiger", mao: "Rabbit", chen: "Dragon", si: "Snake", wu: "Horse", wei: "Goat", shen: "Monkey", you: "Rooster", xu: "Dog", hai: "Pig"
};
const BRANCH_PINYIN: Record<Branch, string> = {
  zi: "Zi", chou: "Chou", yin: "Yin", mao: "Mao", chen: "Chen", si: "Si", wu: "Wu", wei: "Wei", shen: "Shen", you: "You", xu: "Xu", hai: "Hai"
};
const STEM_ELEMENT: Record<Stem, string> = {
  jia: "Wood", yi: "Wood", bing: "Fire", ding: "Fire", wu: "Earth", ji: "Earth", geng: "Metal", xin: "Metal", ren: "Water", gui: "Water"
};
const STEM_YANG: Record<Stem, boolean> = { jia: true, yi: false, bing: true, ding: false, wu: true, ji: false, geng: true, xin: false, ren: true, gui: false };
const STEM_PINYIN: Record<Stem, string> = { jia: "Jia", yi: "Yi", bing: "Bing", ding: "Ding", wu: "Wu", ji: "Ji", geng: "Geng", xin: "Xin", ren: "Ren", gui: "Gui" };

/** Short English names for the 39 minor stars (杂曜), with pinyin for the sheet. */
export const MINOR_EN: Record<MinorStar, [name: string, pinyin: string]> = {
  long_chi: ["Dragon Pool", "Long Chi"], feng_ge: ["Phoenix Hall", "Feng Ge"], tian_xi: ["Joy", "Tian Xi"], hong_luan: ["Romance", "Hong Luan"],
  tai_fu: ["Terrace", "Tai Fu"], feng_gao: ["Honours", "Feng Gao"], san_tai: ["Three Steps", "San Tai"], ba_zuo: ["Eight Seats", "Ba Zuo"],
  en_guang: ["Grace", "En Guang"], tian_gui: ["Dignity", "Tian Gui"], yue_de: ["Moon Virtue", "Yue De"], tian_de_star: ["Heaven Virtue", "Tian De"],
  jie_shen: ["Release", "Jie Shen"], nian_jie: ["Year Release", "Nian Jie"], tian_wu: ["Shaman", "Tian Wu"], tian_fu_blessing: ["Blessing", "Tian Fu"],
  tian_guan: ["Rank", "Tian Guan"], tian_cai: ["Talent", "Tian Cai"], tian_shou: ["Endurance", "Tian Shou"], tian_chu: ["Kitchen", "Tian Chu"],
  tian_yue_moon: ["Rest", "Tian Yue"], tian_shi: ["Messenger", "Tian Shi"], tian_shang: ["Strain", "Tian Shang"], tian_xing: ["Discipline", "Tian Xing"],
  tian_yao: ["Charm", "Tian Yao"], xian_chi: ["Peach Blossom", "Xian Chi"], tian_ku: ["Lament", "Tian Ku"], tian_xu: ["Hollow", "Tian Xu"],
  yin_sha: ["Shade", "Yin Sha"], gu_chen: ["Solitude", "Gu Chen"], gua_su: ["Seclusion", "Gua Su"], jie_lu: ["Roadblock", "Jie Lu"],
  kong_wang: ["Emptiness", "Kong Wang"], xun_kong: ["Gap", "Xun Kong"], jie_kong: ["Pause", "Jie Kong"], tian_kong: ["Sky Void", "Tian Kong"],
  hua_gai: ["Canopy", "Hua Gai"], fei_lian: ["Gossip", "Fei Lian"], po_sui: ["Scatter", "Po Sui"]
};

/** The moving stars marked on decades and years (流禄, 流羊…), by their English star names. */
const MOVING_EN: Record<MovingStar, string> = {
  lu: "Keeper", yang: "Blade", tuo: "Drag", kui: "Noble Guide", yue: "Noble Helper", chang: "Scholar", qu: "Artist", ma: "Horse", luan: "Romance", xi: "Joy"
};
/** 四化 as one letter in chips and grid marks; the legend spells them out. */
const MUTAGEN_LETTER: Record<Mutagen, string> = { lu: "A", quan: "P", ke: "R", ji: "F" };

/** A gloss's name: the part before the colon ("Seed: something forming" → "Seed"). */
const head = (gloss: string) => (gloss.includes(":") ? gloss.slice(0, gloss.indexOf(":")) : gloss).trim();
const SPIRIT_SHORT: Partial<Record<JiangQian, string>> = { tian_sha: "Sky Strain" };

export interface ZiweiNames {
  lang: "en" | "zh";
  branch: (b: Branch) => string;
  stem: (s: Stem) => string;
  /** Stem and branch together, short: 庚午 / "Metal Horse". */
  stemBranch: (s: Stem, b: Branch) => string;
  palace: (p: Palace) => string;
  /** Any star: main, helpful or minor. */
  star: (s: Star | MinorStar) => string;
  /** In the sheet: "Emperor (Zi Wei)" in English; the Chinese name in 中文. */
  starFull: (s: Star | MinorStar) => string;
  brightness: (b: Brightness) => string;
  mutagen: (m: Mutagen) => string;
  /** The chip or grid mark: 禄 / "A". */
  mutagenMark: (m: Mutagen) => string;
  bureau: (b: Bureau) => string;
  changsheng: (k: ChangSheng) => string;
  boshi: (k: BoShi) => string;
  jiangqian: (k: JiangQian) => string;
  suiqian: (k: SuiQian) => string;
  tenGod: (k: TenGod) => string;
  moving: (k: MovingStar) => string;
  pattern: (k: PatternKey) => string;
  /** A stem's element alone ("Metal"); its character in 中文. */
  stemShort: (s: Stem) => string;
  /** The small marks on the detailed chart. */
  tags: { limit: string; years: string; body: string; origin: string; self: string; decade: string; year: string; fly: string; movingDecade: string; movingYear: string; rings: [string, string, string, string] };
}

const TAGS_ZH: ZiweiNames["tags"] = { limit: "小限", years: "流年", body: "身", origin: "来因", self: "自", decade: "大", year: "流", fly: "飞", movingDecade: "运", movingYear: "流", rings: ["长生", "博士", "将前", "岁前"] };
const TAGS_EN: ZiweiNames["tags"] = { limit: "Limit", years: "Years", body: "Body", origin: "Origin", self: "Self ", decade: "D", year: "Y", fly: "Fly ", movingDecade: "D·", movingYear: "Y·", rings: ["Life stage", "Scholar ring", "General ring", "Year ring"] };

const isMain = (s: string): s is MainStar => (MAIN_STARS as readonly string[]).includes(s);
const isMinor = (s: string): s is MinorStar => (MINOR_STARS as readonly string[]).includes(s);

/** The names the chart shows in this library's language. */
export function zwNames(lib: ZiweiLibrary, lang: "en" | "zh"): ZiweiNames {
  if (lang === "zh") {
    return {
      lang,
      branch: (b) => BRANCH_ZH[b],
      stem: (s) => STEM_ZH[s],
      stemBranch: (s, b) => `${STEM_ZH[s]}${BRANCH_ZH[b]}`,
      palace: (p) => PALACE_ZH[p],
      star: (s) => (isMinor(s) ? MINOR_ZH[s] : STAR_ZH[s]),
      starFull: (s) => (isMinor(s) ? MINOR_ZH[s] : STAR_ZH[s]),
      brightness: (b) => BRIGHTNESS_ZH[b],
      mutagen: (m) => `化${MUTAGEN_ZH[m]}`,
      mutagenMark: (m) => MUTAGEN_ZH[m],
      bureau: (b) => BUREAU_ZH[b],
      changsheng: (k) => CHANGSHENG_ZH[k],
      boshi: (k) => BOSHI_ZH[k],
      jiangqian: (k) => JIANGQIAN_ZH[k],
      suiqian: (k) => SUIQIAN_ZH[k],
      tenGod: (k) => TEN_GOD_ZH[k],
      moving: (k) => MOVING_ZH[k],
      pattern: (k) => PATTERN_ZH[k],
      stemShort: (s) => STEM_ZH[s],
      tags: TAGS_ZH
    };
  }
  const main = (s: MainStar) => lib.mainStars.find((x) => x.star === s)!;
  const aux = (s: AuxStar) => lib.auxStars.find((x) => x.star === s)!;
  const star = (s: Star | MinorStar) => (isMinor(s) ? MINOR_EN[s][0] : isMain(s) ? main(s).name : aux(s as AuxStar).name);
  const pinyin = (s: Star | MinorStar) => (isMinor(s) ? MINOR_EN[s][1] : isMain(s) ? main(s).pinyin : aux(s as AuxStar).pinyin);
  return {
    lang,
    branch: (b) => BRANCH_EN[b],
    stem: (s) => `${STEM_YANG[s] ? "Yang" : "Yin"} ${STEM_ELEMENT[s]}`,
    stemBranch: (s, b) => `${STEM_ELEMENT[s]} ${BRANCH_EN[b]}`,
    palace: (p) => lib.palaces.find((x) => x.palace === p)!.name,
    star,
    starFull: (s) => `${star(s)} (${pinyin(s)})`,
    brightness: (b) => lib.labels.brightness[b],
    mutagen: (m) => lib.mutagens.find((x) => x.mutagen === m)!.name,
    mutagenMark: (m) => MUTAGEN_LETTER[m],
    bureau: (b) => lib.labels.bureau[b],
    changsheng: (k) => head(lib.glosses.changsheng[k]),
    boshi: (k) => head(lib.glosses.boshi[k]),
    jiangqian: (k) => SPIRIT_SHORT[k] ?? head(lib.glosses.jiangqian[k]),
    suiqian: (k) => head(lib.glosses.suiqian[k]),
    tenGod: (k) => head(lib.glosses.tenGod[k]),
    moving: (k) => MOVING_EN[k],
    pattern: (k) => lib.patterns.find((x) => x.pattern === k)!.name,
    stemShort: (s) => STEM_ELEMENT[s],
    tags: TAGS_EN
  };
}

/** Pinyin for a branch or stem, for the few places that spell them out in English. */
export const branchPinyin = (b: Branch) => BRANCH_PINYIN[b];
export const stemPinyin = (s: Stem) => STEM_PINYIN[s];
