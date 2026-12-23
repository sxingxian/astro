import { glossesEn } from "./glosses-en";
import { inPalaceEnD } from "./in-palace/en-d";
import { inPalaceEnC } from "./in-palace/en-c";
import { inPalaceEnB } from "./in-palace/en-b";
import { inPalaceEnA } from "./in-palace/en-a";
import { pairsEn1 } from "./pairs/en-1";
import { pairsEn2 } from "./pairs/en-2";
import { pairsEn3 } from "./pairs/en-3";
import { pairsEn4 } from "./pairs/en-4";
import { patternsEn } from "./patterns-en";
import { timingEn } from "./timing-en";
import type { ZiweiLibrary } from "./types";

/** The Zi Wei library in English, batch 1. Original writing for Astro (see STYLE.md). */
export const ziweiEn: ZiweiLibrary = {
  palaces: [
    {
      palace: "life",
      name: "Life",
      short: "Who you are at heart",
      about: "The Life palace is the centre of your chart: your temperament, the way you meet the world and what you reach for when no one is watching. Its stars describe a character, not a fate. Read the rest of the chart through this palace, because every other area of life is lived by the person it describes."
    },
    {
      palace: "siblings",
      name: "Siblings",
      short: "Brothers, sisters and close peers",
      about: "This palace covers your brothers and sisters, and the people who stand beside you as equals: close colleagues, team-mates, old friends who feel like family. It shows the tone of those bonds, where support comes easily and where you may need patience or plain talk."
    },
    {
      palace: "partner",
      name: "Partner",
      short: "Love and long partnership",
      about: "The Partner palace is about the person you share your life with, and how you are in a close, committed bond. It can describe the qualities you're drawn to and the rhythms of give and take. It never names a person or a date; it shows what helps closeness grow."
    },
    {
      palace: "children",
      name: "Children",
      short: "Children, students and what you create",
      about: "This palace covers children in your life, whether your own, family or students, and anything you bring into being: projects, work you mentor, creative pieces. It speaks to how you nurture and pass things on. It doesn't predict pregnancy or a child's sex."
    },
    {
      palace: "wealth",
      name: "Wealth",
      short: "How money comes and goes",
      about: "The Wealth palace shows your style with money: how it tends to come to you, how you keep it and where it slips away. It describes habits and strengths, so you can lean on them. It isn't financial advice, and it never promises a sum."
    },
    {
      palace: "health",
      name: "Health",
      short: "Rest, pace and habits",
      about: "Traditionally the palace of the body. Astro reads it only for how you rest, the pace you keep and the habits that restore you. It doesn't read illness or make medical calls. If something about your health worries you, a doctor is the right person to ask."
    },
    {
      palace: "travel",
      name: "Travel",
      short: "Away from home ground",
      about: "The Travel palace faces your Life palace across the chart. It shows how you come across away from familiar ground: on the move, abroad, in new places and among strangers. Some people grow most once they leave home; this palace shows what goes with you."
    },
    {
      palace: "friends",
      name: "Friends",
      short: "Friends, networks and the people you lead",
      about: "This palace covers friendships, wider networks, and the people who work for or with you. It shows where help tends to come from and how you handle loyalty, favours and teamwork. Read it alongside Siblings for the people closest to you."
    },
    {
      palace: "career",
      name: "Career",
      short: "Work, role and standing",
      about: "The Career palace shows the kind of work that suits you, how you handle responsibility and where your standing grows. It describes a working style, not a job title. With Life and Wealth it forms the triangle that most readings start from."
    },
    {
      palace: "home",
      name: "Home",
      short: "Home, property and family roots",
      about: "The Home palace covers where you live, property, and the feel of your family's place in the world. It describes the kind of home that settles you, and how you build and keep a base. It isn't advice on buying or selling."
    },
    {
      palace: "inner",
      name: "Inner life",
      short: "Contentment, outlook and enjoyment",
      about: "Called the palace of fortune and virtue, it describes your inner weather: what brings you contentment, how you enjoy life and how your mind settles. Many people find this palace explains why the same outer life can feel full to one person and thin to another."
    },
    {
      palace: "parents",
      name: "Parents",
      short: "Parents, mentors and authority",
      about: "This palace covers your parents and the people who guide or oversee you: mentors, teachers, bosses. It shows the tone of those relationships, what you learned from them, and how you take advice and support. It describes patterns, not anyone's worth, including yours."
    }
  ],

  mainStars: [
    {
      star: "zi_wei",
      name: "Emperor",
      pinyin: "Zi Wei",
      keywords: ["dignity", "leadership", "standards"],
      portrait: "The star the whole system is named after: the still point of the sky that everything turns around. Where it sits, there is dignity, a sense of command and a refusal to be ordinary. Zi Wei organises people and resources towards a vision and stays steady under pressure. Its shadow is pride: an emperor without good advisers stops listening. It shines most with helpful stars beside it, and asks you to lead with others rather than above them.",
      dim: "Authority without support can turn into stubbornness. Gather people you trust and let them disagree with you."
    },
    {
      star: "tian_ji",
      name: "Strategist",
      pinyin: "Tian Ji",
      keywords: ["intelligence", "planning", "change"],
      portrait: "The adviser's star. Tian Ji thinks a few moves ahead, notices patterns others miss and loves ideas, learning and a good plan. It is quick, curious and adaptable, often drawn to teaching, research or spiritual questions with age. Its shadow is a restless mind: endless options, second thoughts and worry. It does best when a steadier star or a clear purpose gives all that thinking somewhere to land.",
      dim: "A busy mind may circle without settling. Choose one plan, give it a fair trial, and let it teach you."
    },
    {
      star: "tai_yang",
      name: "Sun",
      pinyin: "Tai Yang",
      keywords: ["warmth", "generosity", "visibility"],
      portrait: "The Sun gives light outward. Where it sits, there is openness, generosity and a pull towards public life and causes bigger than yourself. People with a strong Sun often look after others and are seen doing it. Its strength follows the time of day it sits in: bright at noon, gentler towards night. Its shadow is spreading yourself too thin and feeling unthanked. Warmth lasts longer when you keep some for yourself.",
      dim: "Light that shines on everyone can run low. Pick where your energy matters most, and rest without guilt."
    },
    {
      star: "wu_qu",
      name: "Warrior",
      pinyin: "Wu Qu",
      keywords: ["resolve", "discipline", "results"],
      portrait: "The star that turns decisions into results. Wu Qu is practical, direct and disciplined, especially with money and effort, and it is traditionally the strongest wealth star because it earns steadily rather than by luck. It acts while others deliberate. Its shadow is bluntness: it can show care through doing rather than saying, and forget that people need words too. Its best work mixes firmness with a little tenderness.",
      dim: "Effort may feel heavy or go unrewarded for a while. Keep going at a pace you can hold, and soften where you can."
    },
    {
      star: "tian_tong",
      name: "Content",
      pinyin: "Tian Tong",
      keywords: ["ease", "kindness", "enjoyment"],
      portrait: "The gentle, good-humoured star. Tian Tong brings kindness, optimism and an easy way with people; it is the friend who makes everyone comfortable. It values enjoyment and calm, and it tends to bounce back. Its shadow is comfort itself: it can avoid hard things for as long as life allows. Tradition says it grows strongest through some early difficulty, which turns its easy nature into real resilience.",
      dim: "Ease may slide into putting things off. Take the hard step early, and the calm you like will follow."
    },
    {
      star: "lian_zhen",
      name: "Principle",
      pinyin: "Lian Zhen",
      keywords: ["principle", "charisma", "ambition"],
      portrait: "The most complex of the fourteen. Lian Zhen holds strong principles and strong desires at the same time: it believes in rules and knows how to work a room. It brings charisma, social intelligence and drive, and is at home in public roles, law, persuasion and the arts. Its shadow is the grey zone between ideals and ambition, and intense feelings in love. It asks you to choose clearly what you stand for.",
      dim: "Strong feelings may pull against your principles. Slow down, name what you value, and act from that."
    },
    {
      star: "tian_fu",
      name: "Treasury",
      pinyin: "Tian Fu",
      keywords: ["stewardship", "security", "quality"],
      portrait: "The steward of the sky and Zi Wei's counterpart. Tian Fu keeps, protects and grows what exists. It values stability, quality and a good reserve, and it is often refined and quietly generous within its means. People trust it to manage. Its shadow is caution that turns into guarding what's comfortable instead of building what's needed. It does well when it lets a little risk in.",
      dim: "Security may feel thin, or caution may hold you back. Build a small reserve, then let yourself try something new."
    },
    {
      star: "tai_yin",
      name: "Moon",
      pinyin: "Tai Yin",
      keywords: ["sensitivity", "care", "quiet growth"],
      portrait: "The Moon is receptive, imaginative and caring. Where it sits, there is feeling, an eye for beauty and order, and a talent for quiet, steady growth, including savings and a well-kept home. It often comes alive at night. Like the Sun, its strength follows the hour it sits in: fullest in the night branches. Its shadow is moodiness and caring for everyone except yourself.",
      dim: "Feelings may run low or go unspoken. Say what you need, and give yourself the care you give others."
    },
    {
      star: "tan_lang",
      name: "Desire",
      pinyin: "Tan Lang",
      keywords: ["appetite", "charm", "many talents"],
      portrait: "The star of wanting. Tan Lang brings appetite for life, charm, curiosity and a long list of talents and interests: arts, people, pleasure, learning, sometimes the spiritual. It is magnetic and sociable. Its shadow is excess: too many pursuits at once, or pleasures that cost more than they give. Tradition also links it to later blossoming, when its energy finds one deep direction.",
      dim: "Wanting everything can scatter you. Choose the desire that matters most and give it your best hours."
    },
    {
      star: "ju_men",
      name: "Great Gate",
      pinyin: "Ju Men",
      keywords: ["speech", "analysis", "questions"],
      portrait: "The star of the mouth and the probing mind. Ju Men questions, investigates and speaks; it excels at teaching, law, research and any work where words or doubt are tools. It sees what's hidden and isn't afraid to say it. Its shadow is friction: misunderstandings, gossip or arguments when words land harder than meant. Used well, its honesty clears the air.",
      dim: "Words may cause friction or be misread. Check what you heard, and say difficult things with care."
    },
    {
      star: "tian_xiang",
      name: "Minister",
      pinyin: "Tian Xiang",
      keywords: ["fairness", "service", "balance"],
      portrait: "The trusted minister. Tian Xiang is fair-minded, tidy and reliable; it keeps things balanced and is often the person others turn to when something needs smoothing over. It serves a purpose well and cares about doing things properly. Its shadow is following others' plans before its own, or saying yes to everyone. It is strongly coloured by the stars beside it, so read it with its neighbours.",
      dim: "Balance may become people-pleasing. Choose one cause to serve well, and say no to the rest."
    },
    {
      star: "tian_liang",
      name: "Elder",
      pinyin: "Tian Liang",
      keywords: ["guidance", "protection", "experience"],
      portrait: "The elder's star: protective, principled and wise beyond its years. Tian Liang looks after people, gives advice and often seems older than its age. Tradition calls it a star that turns trouble into lessons, so difficulties tend to end in understanding. Its shadow is lecturing or taking on others' burdens uninvited. It shines in teaching, care, law and any role that guards others.",
      dim: "Care may turn into carrying too much. Offer help when it's asked for, and let others learn their own way."
    },
    {
      star: "qi_sha",
      name: "Commander",
      pinyin: "Qi Sha",
      keywords: ["decisiveness", "courage", "independence"],
      portrait: "The general's star. Qi Sha is decisive, brave and independent; it acts quickly, takes charge in a crisis and dislikes half-measures. It pioneers, starts things and leads from the front. Its shadow is impatience and going it alone, and a life with sharp turns. With Po Jun and Tan Lang it forms the trio of changemakers. It grows wiser by learning when to wait.",
      dim: "Bold moves may come too fast. Pause before the big decision, and bring others along."
    },
    {
      star: "po_jun",
      name: "Breaker",
      pinyin: "Po Jun",
      keywords: ["renewal", "boldness", "change"],
      portrait: "The star that breaks old forms to make new ones. Po Jun brings boldness, restlessness and a gift for starting over; it clears away what no longer works. It thrives in change, pioneering work and reinvention. Its shadow is breaking more than needs breaking, or never settling long enough to build. Its best chapters come when the clearing is followed by patient rebuilding.",
      dim: "Change may come as upheaval. Keep what still serves you, and rebuild one piece at a time."
    }
  ],

  auxStars: [
    { star: "zuo_fu", name: "Left Aide", pinyin: "Zuo Fu", kind: "helpful", about: "A helper star: steady support from peers and colleagues. Where it sits, people tend to show up and lend a hand, and you work well in a team." },
    { star: "you_bi", name: "Right Aide", pinyin: "You Bi", kind: "helpful", about: "Zuo Fu's partner: help that arrives quietly, often from unexpected people. It brings tact and adaptability, and a talent for working behind the scenes." },
    { star: "wen_chang", name: "Scholar", pinyin: "Wen Chang", kind: "helpful", about: "The star of study, writing and credentials. It brings clear thinking, a good way with words, and success through learning, exams and formal work." },
    { star: "wen_qu", name: "Artist", pinyin: "Wen Qu", kind: "helpful", about: "Wen Chang's partner, more lyrical than formal: talent in the arts, music and speech, quick wit and charm. It favours creative and expressive work." },
    { star: "tian_kui", name: "Noble Guide", pinyin: "Tian Kui", kind: "helpful", about: "A star of benefactors: help from people in a position to give it, often senior or male figures, arriving openly when it's needed most." },
    { star: "tian_yue", name: "Noble Helper", pinyin: "Tian Yue", kind: "helpful", about: "Tian Kui's partner: help from benefactors that comes more quietly or in private, often from women or from people behind the scenes." },
    { star: "qing_yang", name: "Blade", pinyin: "Qing Yang", kind: "difficult", about: "A sharp, forceful star. It brings drive and cutting decisiveness, and can also bring conflict or haste. Used deliberately, it gives the courage to act." },
    { star: "tuo_luo", name: "Drag", pinyin: "Tuo Luo", kind: "difficult", about: "Qing Yang's partner, slower and more persistent: delays, second-guessing and things dragging on. Patience and persistence turn it into staying power." },
    { star: "huo_xing", name: "Fire", pinyin: "Huo Xing", kind: "difficult", about: "Sudden heat: quick tempers, fast moves and sudden changes. It can also bring sudden opportunities. It asks you to cool down before deciding." },
    { star: "ling_xing", name: "Bell", pinyin: "Ling Xing", kind: "difficult", about: "Huo Xing's partner, quieter but longer-lasting: tension that simmers rather than flares. It rewards calm, patient and steady handling of pressure." },
    { star: "di_kong", name: "Void", pinyin: "Di Kong", kind: "difficult", about: "An empty space: ideas that don't land, plans that thin out. It also brings unusual thinking and a spiritual streak. Keep plans concrete." },
    { star: "di_jie", name: "Drain", pinyin: "Di Jie", kind: "difficult", about: "Di Kong's partner: things slipping away, especially effort or money spent without return. Check details and keep a buffer, and it becomes caution." },
    { star: "lu_cun", name: "Keeper", pinyin: "Lu Cun", kind: "other", about: "A star of steady income and keeping what you have. It brings security through patience and saving, and a careful, sometimes cautious, nature." },
    { star: "tian_ma", name: "Horse", pinyin: "Tian Ma", kind: "other", about: "The travelling star: movement, change of place and busy schedules. With helpful stars it brings gains on the move; alone it can feel like constant motion." }
  ],

  mutagens: [
    { mutagen: "lu", name: "Abundance", about: "Abundance (Hua Lu) marks where things flow: opportunity, ease, support and often money. The palace holding it is where life tends to give, and where effort pays back most readily." },
    { mutagen: "quan", name: "Power", about: "Power (Hua Quan) marks where you take charge: control, skill and the will to make things happen. The palace holding it is where you lead, decide and build influence." },
    { mutagen: "ke", name: "Recognition", about: "Recognition (Hua Ke) marks where your name and good conduct help you: reputation, learning and timely help. The palace holding it is where you're seen at your best." },
    { mutagen: "ji", name: "Friction", about: "Friction (Hua Ji) marks where effort concentrates: concern, attachment and the lessons that take time. It isn't bad luck. The palace holding it is where care and patience matter most." }
  ],

  inPalace: [...inPalaceEnA, ...inPalaceEnB, ...inPalaceEnC, ...inPalaceEnD],
  pairs: [...pairsEn1, ...pairsEn2, ...pairsEn3, ...pairsEn4],
  patterns: patternsEn,
  timing: timingEn,

  labels: {
    brightness: { miao: "Peak", wang: "Strong", de: "Good", li: "Fair", ping: "Even", bu: "Weak", xian: "Dim" },
    bureau: { water2: "Water bureau 2", wood3: "Wood bureau 3", metal4: "Metal bureau 4", earth5: "Earth bureau 5", fire6: "Fire bureau 6" },
    direction: {
      zi: "North", chou: "North by east", yin: "East by north", mao: "East", chen: "East by south", si: "South by east",
      wu: "South", wei: "South by west", shen: "West by south", you: "West", xu: "West by north", hai: "North by west"
    },
    polarity: { yang_male: "Yang male", yin_male: "Yin male", yang_female: "Yang female", yin_female: "Yin female" }
  },
  glosses: glossesEn
};
