import type { Glosses } from "./types";

/**
 * Short English glosses for the detailed chart: minor stars, the four rings of spirits and 十神. Claude's own
 * wording, kept to the safety rules (no lifespan, illness or fixed fate); editable in the portal.
 */
export const glossesEn: Glosses = {
  minor: {
    long_chi: "craft and talent", feng_ge: "taste and presentation", tian_xi: "good news, celebrations", hong_luan: "romance and warmth",
    tai_fu: "formal support, standing", feng_gao: "titles and recognition", san_tai: "rising standing", ba_zuo: "a seat at the table",
    en_guang: "favour, being noticed", tian_gui: "dignified help", yue_de: "gentle protection", tian_de_star: "kindness returned",
    jie_shen: "knots that untangle", nian_jie: "this year's knots loosen", tian_wu: "intuition, ritual, what's passed down",
    tian_fu_blessing: "contentment, small luck", tian_guan: "rank, proper channels", tian_cai: "natural ability",
    tian_shou: "staying power, patience", tian_chu: "food and hospitality", tian_yue_moon: "rest and pace; mind your energy",
    tian_shi: "mind the timing", tian_shang: "small setbacks; go carefully", tian_xing: "rules, discipline, firmness",
    tian_yao: "charm and artistic flair", xian_chi: "pleasure and attraction", tian_ku: "feelings that need words",
    tian_xu: "plans that feel hollow; firm them up", yin_sha: "small intrigues; keep things open", gu_chen: "independence, time alone",
    gua_su: "self-reliance, quiet", jie_lu: "plans held up for a while", jie_kong: "a road paused for a while; keep plans concrete", kong_wang: "effort that slips; keep it concrete",
    xun_kong: "thinner than it looks", tian_kong: "lofty ideas, some distance", hua_gai: "art, spirit, solitude",
    fei_lian: "gossip, careless words", po_sui: "scattered energy, small losses"
  },
  changsheng: {
    chang_sheng: "Birth: fresh growth", mu_yu: "Bathing: restless, image-minded", guan_dai: "Capping: taking shape",
    lin_guan: "Office: capable, in charge", di_wang: "Peak: at full strength", shuai: "Easing: past the peak",
    bing: "Ebb: energy runs lower", si: "Stillness: quiet, dormant", mu: "Storehouse: kept in reserve",
    jue: "Cut-off: a clean break", tai: "Seed: something forming", yang: "Nurture: being looked after"
  },
  boshi: {
    bo_shi: "Scholar: insight, learning", li_shi: "Strongman: drive and weight", qing_long: "Green Dragon: happy events",
    xiao_hao: "Small spend: minor outgoings", jiang_jun: "General: boldness", zou_shu: "Petition: paperwork, good news in writing",
    fei_lian: "Gossip: careless words", xi_shen: "Joy: celebrations", bing_fu: "Weary: pace yourself",
    da_hao: "Big spend: larger outgoings", fu_bing: "Hidden setback: check the details", guan_fu: "Officialdom: forms and disputes"
  },
  jiangqian: {
    jiang_xing: "General's star: leadership", pan_an: "Saddle: promotion, recognition", sui_yi: "Year horse: movement, travel",
    xi_shen: "Rest: low drive, recharge", hua_gai: "Canopy: art, solitude", jie_sha: "Robbery: guard your things",
    zai_sha: "Mishap: take care", tian_sha: "Strain from above", zhi_bei: "Backbiting: talk behind backs",
    xian_chi: "Peach blossom: charm, pleasure", yue_sha: "Moon strain: low mood", wang_shen: "Scatter: things go missing"
  },
  suiqian: {
    sui_jian: "Year lord: the year's main business", hui_qi: "Gloom: a heavier mood", sang_men: "Heavy news: be there for others",
    guan_suo: "Chain: tied up by obligations", guan_fu: "Charge: disputes, forms", xiao_hao: "Small spend: minor outgoings",
    sui_po: "Year breaker: change and disruption", long_de: "Dragon virtue: help arrives", bai_hu: "White tiger: haste, friction",
    tian_de: "Heaven virtue: protection", diao_ke: "Visitor: a low mood passing through", bing_fu: "Weary: pace yourself"
  },
  tenGod: {
    bi_jian: "Peer: friends and equals", jie_cai: "Rival: competing for the same thing", shi_shen: "Output: enjoyment, easy talent",
    shang_guan: "Expression: sharp talent, pushing limits", pian_cai: "Windfall: deals and openings", zheng_cai: "Wealth: steady earning",
    qi_sha: "Pressure: challenge and drive", zheng_guan: "Authority: duty and rules", pian_yin: "Insight: unusual learning",
    zheng_yin: "Support: care and learning"
  }
};
