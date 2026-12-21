/**
 * A question to sit with for each card (professional reader plan, 21 Dec 2026, Part 1): open, about the person
 * themselves, never a prediction. Editable in the portal as "<cardId>.reflect".
 */
const majors: Record<string, string> = {
  "the-fool": "What would you try if you trusted yourself to learn as you go?",
  "the-magician": "Which of your skills is ready to be used on purpose right now?",
  "the-high-priestess": "What do you already know, quietly, that you haven't said out loud?",
  "the-empress": "What in your life is asking to be nurtured rather than pushed?",
  "the-emperor": "Where would a little more structure give you more freedom?",
  "the-hierophant": "Which tradition or teacher still serves you, and which have you outgrown?",
  "the-lovers": "What choice in front of you would honour what you value most?",
  "the-chariot": "Where do you want to go, and what is pulling you in two directions?",
  "strength": "Where could gentleness do more than force?",
  "the-hermit": "What would you hear if you gave yourself an hour of quiet?",
  "wheel-of-fortune": "What part of this change is yours to steer, and what can you let turn?",
  "justice": "What would the fair and honest thing look like here, including towards yourself?",
  "the-hanged-man": "What might you see if you stopped pushing and looked from another angle?",
  "death": "What is ready to end so that something new has room?",
  "temperance": "Where in your life would a better balance make the biggest difference?",
  "the-devil": "What habit or attachment has more hold on you than you'd like?",
  "the-tower": "What has been shaken loose, and what truth did it show you?",
  "the-star": "Where has hope quietly come back, and who could you share it with?",
  "the-moon": "What feeling are you not yet able to name, and what might it be telling you?",
  "the-sun": "What is going well right now that you could let yourself enjoy fully?",
  "judgement": "What are you being called to wake up to, or to forgive?",
  "the-world": "What is complete, and how will you mark it before you begin again?",
  "la-foundre": "What just became clear to you, and what is the first step it points to?",
  "le-consultant": "If you stepped back and saw yourself as a friend would, what would you notice?"
};

const minors: Record<string, string[]> = {
  wands: [
    "What idea has sparked in you lately that deserves a little fuel?",
    "Of the paths in front of you, which one makes you lean forward?",
    "What are you building that needs patience while it grows?",
    "Who or what makes you feel at home, and how could you celebrate it?",
    "What is the friction around you trying to sharpen in you?",
    "What progress could you let yourself be proud of today?",
    "What is worth standing your ground for, and what isn't?",
    "What is moving quickly, and how can you keep your footing?",
    "What has kept you going so far, and what do you need now to rest?",
    "What are you carrying that isn't yours to carry?",
    "What are you curious about that you haven't let yourself explore?",
    "Where is your enthusiasm running ahead of your plan?",
    "How could you share your warmth without burning yourself out?",
    "What vision are you ready to lead others towards?"
  ],
  cups: [
    "What feeling is asking for room in your life right now?",
    "Which connection feels mutual, and how can you tend it?",
    "Who are the people you are glad to share good news with?",
    "What are you overlooking because you've stopped expecting much?",
    "What loss needs grieving before you can see what remains?",
    "Which memory is comforting you, and which one is holding you back?",
    "Of all the options you're imagining, which one is real enough to act on?",
    "What are you ready to walk away from in search of something truer?",
    "What wish of yours has already come true, at least in part?",
    "What does peace at home look like for you?",
    "What gentle message have you been receiving and not answering?",
    "What ideal are you following, and does it fit the real situation?",
    "How can you care for others today without losing yourself?",
    "Where could steady calm help more than strong feeling?"
  ],
  swords: [
    "What truth would make everything simpler if you said it plainly?",
    "What decision are you avoiding, and what are you afraid it will cost?",
    "What hurt needs acknowledging before you can move past it?",
    "Where do you need to rest before you think any more?",
    "Which fight is worth having here, and what would winning cost you?",
    "What are you leaving behind as you move towards calmer water?",
    "Where are you being clever when being open would serve you better?",
    "Which of the limits you feel are real, and which are fears?",
    "What worry could you write down and set aside until morning?",
    "What has reached its end, and what can begin once you accept it?",
    "What question would you ask if you weren't afraid of the answer?",
    "Where is your drive helping you, and where is it trampling others?",
    "What do you see clearly that others might need you to say kindly?",
    "What would a fair and reasoned decision look like here?"
  ],
  pentacles: [
    "What small, real opportunity is in front of you right now?",
    "What could you put down so the rest stays in balance?",
    "Who could you build something better with than alone?",
    "What are you holding onto for security that you could loosen?",
    "Where could you ask for help instead of going without?",
    "Where is giving and receiving out of balance in your life?",
    "What are you growing that needs more time, not more effort?",
    "What skill would you like to practise until it becomes second nature?",
    "What comfort have you earned, and can you enjoy it without guilt?",
    "What do you want to pass on, and what do you want to stop repeating?",
    "What would you like to learn, one patient step at a time?",
    "What routine would make the days ahead easier?",
    "How can you look after yourself in a practical way today?",
    "What does security really mean to you, beyond money?"
  ]
};

const RANKS = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "page", "knight", "queen", "king"];

export const REFLECT: Readonly<Record<string, string>> = {
  ...majors,
  ...Object.fromEntries(Object.entries(minors).flatMap(([suit, qs]) => qs.map((q, i) => [`${RANKS[i]}-of-${suit}`, q])))
};
