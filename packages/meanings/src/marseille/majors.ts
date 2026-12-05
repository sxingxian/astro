import type { Meaning } from "../types";

/**
 * Astro Marseille's own meanings for the 22 trumps (owner-approved doc, 5 Dec 2026), read the Marseille way: the
 * numbered order (Justice VIII, Strength XI), the two decades, Le Mat outside the sequence. Bodies the doc left short
 * of the house limits were lengthened in the same voice (Task 3, ruling R3). Listed in Astro's card order.
 */
export const majors: Meaning[] = [
  {
    cardId: "the-fool",
    upright: {
      summary: "Free movement that belongs to no single place",
      body: [
        "Le Mat carries no number, so he can stand before the first trump or after the last. He is energy on the road: a traveller with a small bundle, moving because moving is what he is. When he appears, something in you wants to go, even before you know where.",
        "This is the freedom of not being pinned down by roles, plans or other people's expectations. It can be wise foolishness, the kind that tries what sensible people only talk about. It asks you to travel light and keep your eyes open. Notice what you could put down to move more easily: an old story about yourself, a duty you have outgrown, a worry carried out of habit.",
        "Use the energy, but give it a direction. One clear next step turns wandering into a journey."
      ]
    },
    reversed: {
      summary: "Restless drifting, or freedom held back",
      body: [
        "Reversed, the road loses its shape. You may be busy without going anywhere, or running from something rather than toward anything. The urge to leave can hide a wish not to choose. Restlessness is worth listening to, but it rarely tells you the whole truth on its first try.",
        "It can also show the opposite: a strong pull to move, kept in check by fear of what others will say. Ask what the movement is for, and what it would cost to stay still a little longer."
      ]
    },
    asTheme: "A free, unfixed energy runs through this part of the story; what matters is where you let it carry you.",
    positions: {
      past: "A time of wandering or breaking away set much of the present in motion.",
      present: "You are on the move, or want to be; choose a direction before the energy scatters.",
      future: "A call to leave something behind may come; keep your bundle light."
    }
  },
  {
    cardId: "the-magician",
    upright: {
      summary: "A first move made with whatever is on the table",
      body: [
        "Le Bateleur opens the sequence. He is a street performer with a small table of cups, coins and tools, starting the show with what he has. The card speaks of beginnings, wit and the confidence to try.",
        "You do not need every resource before you start. Lay out what you already hold, choose one thing to do with it, and let skill grow by doing. Quick thinking and a light touch serve you well now. Make a list of what is already within reach: a skill, a contact, an hour, an idea half-formed. You may find the show can begin today, in a small way, with exactly what is there.",
        "Keep the performance honest. The same hands that make magic can also make tricks."
      ]
    },
    reversed: {
      summary: "Clever moves that go nowhere, or a start held back",
      body: [
        "Reversed, the table is crowded but nothing begins. You may be juggling too many options, or waiting until you feel ready. Talent without commitment stays a rehearsal. Pick the smallest real move you could make this week, and let it count as the start.",
        "It can also warn of sleight of hand: a promise, from you or someone near you, that sounds better than it is. Check what is really on the table. Ask for the details, give your own word only where you can keep it, and let trust be earned by what actually happens."
      ]
    },
    asTheme: "Beginnings and resourcefulness shape this position; what happens depends on your first real move.",
    positions: {
      past: "A start you made with little more than nerve laid the ground you stand on.",
      present: "You have enough to begin; choose one thing and do it.",
      future: "A new opening may ask you to improvise; keep your tools within reach."
    }
  },
  {
    cardId: "the-high-priestess",
    upright: {
      summary: "Knowledge that grows quietly, in its own time",
      body: [
        "La Papesse sits with an open book, veiled and unhurried. She is study, patience and the kind of understanding that cannot be rushed. Something is gestating, an idea, a decision, a feeling, and it needs time before it is spoken.",
        "She asks you to read before you act. Gather what you need to know, keep your own counsel, and trust that clarity comes from attention rather than haste. Second in the sequence, she answers Le Bateleur's quick start with depth: what he begins, she studies until it is understood. There is no shame in not knowing yet.",
        "A private notebook, a quiet hour, a question left open overnight: these are her tools."
      ]
    },
    reversed: {
      summary: "Knowledge kept too close, or patience turned to stillness",
      body: [
        "Reversed, waiting may have become avoidance. You might know more than you admit, even to yourself, or keep others at a distance in the name of discretion. Privacy is healthy; secrecy that leaves you lonely or stuck is worth a second look.",
        "It can also mean ignoring your own inner voice in favour of what the book says. Open the veil a little: share one thing you have been holding back. Choose someone you trust, and notice how it feels to be known a little more."
      ]
    },
    asTheme: "Quiet learning and patience run through this position; the answer ripens rather than arrives.",
    positions: {
      past: "A time of study or reflection gave you knowledge you still draw on.",
      present: "Gather and wait; speak when the understanding is complete.",
      future: "Something you are learning now will be needed later; keep reading."
    }
  },
  {
    cardId: "the-empress",
    upright: {
      summary: "Ideas that want to grow and be expressed",
      body: [
        "L'Impératrice follows the quiet of La Papesse with expression and growth. Where II gathers, III brings forth: ideas take shape, words find their way out, projects begin to flower. Her energy is creative, warm and abundant.",
        "Let things grow without over-managing them. Speak the idea, sketch the plan, plant the seed. Beauty, pleasure and care for the body belong here too. Notice what makes you feel alive and generous, and give it a little more of your time. Creativity here is not only art: it can be a meal, a garden, a friendship or a business taking shape.",
        "What you nurture now, with attention rather than control, has room to become more than you planned."
      ]
    },
    reversed: {
      summary: "Creativity blocked, or growth without form",
      body: [
        "Reversed, the flow stalls. You may doubt the value of what you make, or hold back from saying what you feel. Ideas pile up without being shared. Perfection can be a quiet way of never letting anything out; something unfinished and shared often teaches more than something polished and hidden.",
        "It can also show growth running wild: too many projects, too much said, nothing given shape. Pick one thing to bring to life and tend it well. Abundance needs a garden wall as well as rich soil."
      ]
    },
    asTheme: "Creation and expression shape this position; what you let grow here will bear fruit.",
    positions: {
      past: "A creative or generous season helped bring the present into being.",
      present: "Something wants to be expressed; give it a voice and a little room.",
      future: "A time of growth may come; prepare the ground now."
    }
  },
  {
    cardId: "the-emperor",
    upright: {
      summary: "Firm ground, clear rules, steady hands",
      body: [
        "L'Empereur brings what L'Impératrice creates into the solid world. He is structure, stability and the authority to hold things in place. Four is the number of the square, the foundation, the walls that let life go on safely inside.",
        "This is a time to organise, to set limits, to take responsibility for what is yours. Practical decisions made calmly now give you somewhere firm to stand. A routine, a clear plan, an agreement about who does what: these are not dull details but the walls of a home. Where L'Impératrice lets things grow, L'Empereur makes sure they have a safe place to keep growing.",
        "Power used well protects. Ask whether your rules serve the life inside them."
      ]
    },
    reversed: {
      summary: "Rigid control, or ground that will not hold",
      body: [
        "Reversed, structure becomes a cage. Rules may be kept for their own sake, or authority, yours or someone else's, may harden into control. Notice where you feel you must hold everything tightly, and ask what would happen if you trusted others with a little of it.",
        "It can also show the opposite: no firm footing, plans that never become routines, a lack of anyone willing to decide. Choose one area of life to give a clear shape. Steadiness is built one kept promise at a time."
      ]
    },
    asTheme: "Order and responsibility shape this position; what you build solidly here will last.",
    positions: {
      past: "Structure you put in place, or someone's steady support, gave you a base.",
      present: "Take charge of the practical; a clear plan steadies everything around it.",
      future: "A time will come to stand firm; build the foundation now."
    }
  },
  {
    cardId: "the-hierophant",
    upright: {
      summary: "A bridge between what you know and what you are learning",
      body: [
        "Le Pape sits before two listeners, his hand raised to teach or bless. Five stands at the centre of the first decade: a meeting point. He is the teacher, the guide, the tradition that passes knowledge from one person to another.",
        "Seek or offer good counsel now. A mentor, a lineage, a practice with its own wisdom can carry you further than going alone. Listen well, and speak what you know with care. Good teaching is a two-way bridge: the best questions often come from the listener. Think of who has shaped how you see the world, and what you have quietly passed on to others.",
        "What you learn here is meant to be handed on."
      ]
    },
    reversed: {
      summary: "Advice that doesn't fit, or a refusal to listen",
      body: [
        "Reversed, the bridge wobbles. Guidance may feel empty, rules may be followed without meaning, or a teacher may expect obedience rather than understanding. You may also be the one repeating what you were taught without checking whether you still believe it.",
        "It can also show you closing off from help you need. Ask which voices you trust, and why; keep what serves you and set aside the rest. Respect for tradition and the freedom to question can live side by side, and the best teachers welcome both."
      ]
    },
    asTheme: "Teaching, tradition and good counsel shape this position; who you listen to matters here.",
    positions: {
      past: "A teacher, a tradition or wise advice shaped how you see things now.",
      present: "Ask for guidance, or offer it; a conversation can open the way.",
      future: "You may become the one others learn from; stay a good student first."
    }
  },
  {
    cardId: "the-lovers",
    upright: {
      summary: "A choice of the heart between two paths",
      body: [
        "In the Marseille tradition L'Amoureux stands between two figures, with a small archer overhead ready to let his arrow fly. The card is less about romance than about choosing: between people, values, ways of living. It is the moment the heart has to say which way.",
        "You may feel pulled in two directions, each with its own truth. Feel both fully, then choose what you can stand behind. Relationships, partnerships and things you love belong here, as places where choice matters. Listen to your body as well as your reasons: the option that leaves you lighter often knows something your lists do not.",
        "A real choice closes one door so another can open. That is its gift."
      ]
    },
    reversed: {
      summary: "Indecision, or a choice made for the wrong reasons",
      body: [
        "Reversed, the arrow hangs in the air. You may be avoiding a choice in the hope it will make itself, or letting others decide for you. Not choosing is also a choice, and it tends to hand the decision to chance or to whoever speaks loudest.",
        "It can also show a decision taken from fear, habit or the wish to please. Ask what you truly want, and what you are willing to let go of to have it. A choice that is truly yours may still feel uncertain, yet it is easier to live with."
      ]
    },
    asTheme: "Choice and relationship shape this position; what you decide with your heart leads the way.",
    positions: {
      past: "A choice you made, or a bond you formed, set the direction you are still on.",
      present: "Two paths are before you; let your values break the tie.",
      future: "An important choice or meeting may come; know what matters to you before it does."
    }
  },
  {
    cardId: "the-chariot",
    upright: {
      summary: "Moving forward under your own command",
      body: [
        "Le Chariot takes the choice made in VI out into the world. A crowned figure rides forward, steady at the centre while the horses pull. Seven completes the active half of the first decade: this is achievement, travel and progress you can see.",
        "Now is a time to act and keep going. Hold your direction, keep both horses, your head and your heart, moving the same way, and you will cover real ground. Set a clear destination and a few markers along the way, so you can see your progress and correct course early. Obstacles are part of the road, not proof that you are on the wrong one.",
        "Success here comes from self-command more than force."
      ]
    },
    reversed: {
      summary: "Pulled two ways, or speed without steering",
      body: [
        "Reversed, the horses tug in different directions. Effort goes everywhere and the chariot barely moves, or it moves fast with no one steering. This can happen when part of you wants one thing and part of you wants another; naming both is the first step to getting them to pull together.",
        "It can also mean a win that has gone to your head. Slow down, take the reins again, and decide where you are actually going. Progress counts most when it takes you somewhere you still want to be."
      ]
    },
    asTheme: "Determined movement shapes this position; progress comes from holding your direction.",
    positions: {
      past: "A push forward, or a hard-won success, carried you to where you are.",
      present: "Act with focus and keep going; momentum is on your side if you steer.",
      future: "A time of movement or travel may come; know your destination before you set off."
    }
  },
  {
    cardId: "strength",
    upright: {
      summary: "Strength that tames with gentleness",
      body: [
        "La Force opens the second decade of trumps, where the work turns inward. A woman calmly holds open the jaws of a lion, without strain. In the Marseille order she is XI: a new beginning, made with inner power rather than outer action.",
        "Your strength now is patience and steadiness. Strong feelings, appetites or fears do not need to be fought; they need to be met calmly and guided. Courage here is quiet. It may look like a deep breath before you answer, a kind word to yourself on a hard day, or staying with a difficult feeling until it softens. The lion is not your enemy; it is your own energy, waiting to be led.",
        "What you master gently stays mastered."
      ]
    },
    reversed: {
      summary: "Force where gentleness is needed, or strength doubted",
      body: [
        "Reversed, the lion pulls free, or the hands grip too hard. You may be forcing a situation, or being ruled by a feeling you would rather direct. Anger, worry or craving can take the reins when you are tired; rest and kindness give them back.",
        "It can also show a lack of faith in your own strength. Remember a time you stayed steady under pressure; you can do it again. Gentle strength grows with use, and every calm response makes the next one a little easier."
      ]
    },
    asTheme: "Inner strength and calm courage shape this position; gentleness gets further than force.",
    positions: {
      past: "You found strength you didn't know you had, and it changed you.",
      present: "Meet what is wild in you or around you calmly; steadiness wins.",
      future: "A test of patience may come; build your calm now."
    }
  },
  {
    cardId: "the-hermit",
    upright: {
      summary: "The lantern of experience, carried slowly",
      body: [
        "L'Hermite closes the first decade with a lantern held up and a staff in hand. He walks slowly, looking back as much as forward. Nine is near the end of a cycle: a time to gather what you have learned before the wheel turns.",
        "Step back from the noise. Time alone, a long walk, an honest look at your own path will show you more than another round of advice. Your experience is the light you need. Ask what the last stretch of road has taught you, and which lessons you keep having to learn again.",
        "What you find can light the way for others too, when you are ready to share it."
      ]
    },
    reversed: {
      summary: "Isolation that has gone on too long, or a light refused",
      body: [
        "Reversed, solitude may have become withdrawal. You might be hiding from people or decisions, calling it reflection. Quiet that once restored you can slowly turn into a wall, and it may take a small effort to step outside it: a message, a visit, a shared meal.",
        "It can also show a refusal to slow down when slowing down is what is needed. Ask whether you need more quiet or more company, and give yourself that. Both can be forms of care, and only you know which one is missing now."
      ]
    },
    asTheme: "Reflection and hard-won wisdom shape this position; slowness here is a strength.",
    positions: {
      past: "A period alone, or a crisis you worked through, gave you insight you still carry.",
      present: "Withdraw a little and look honestly; your own lantern is enough.",
      future: "A time of retreat or reflection may come; welcome it rather than fight it."
    }
  },
  {
    cardId: "wheel-of-fortune",
    upright: {
      summary: "A cycle turns, and the ground shifts",
      body: [
        "La Roue de Fortune stands at the end of the first decade: one cycle completes and another begins. Creatures rise and fall on the wheel while it turns. Nothing here stays where it is for long.",
        "Change is moving, and some of it is outside your control. What you can choose is how you meet it. Notice what is rising, let go of what is falling, and look for the opening that every turn brings. Ask where you are on the wheel right now: climbing, at the top, coming down or waiting at the bottom. Each place asks for something different, and none of them lasts.",
        "Good fortune favours those who are ready to move when the wheel does."
      ]
    },
    reversed: {
      summary: "Stuck at one point of the cycle, or resisting the turn",
      body: [
        "Reversed, the wheel seems jammed. The same pattern may keep repeating, or you may be holding on to a moment that has already passed. Repetition is often an invitation: the lesson comes round again until something in how you respond is different.",
        "It can also show a run of bad luck that feels personal. Look for the part of the pattern you can change, however small, and change it. The wheel keeps turning even when it feels stuck, and a hard stretch is not the whole story."
      ]
    },
    asTheme: "Cycles and change shape this position; timing matters more than force here.",
    positions: {
      past: "A turn of fortune, welcome or not, changed the course of things.",
      present: "Something is shifting; move with it and watch for the opening.",
      future: "A new cycle may begin; finish what belongs to the old one."
    }
  },
  {
    cardId: "justice",
    upright: {
      summary: "A clear, fair weighing of what is due",
      body: [
        "In the Marseille order Justice is VIII, the number of balance and of things settled in their right place. She sits facing you with a sword upright in one hand and scales in the other. She weighs, then she decides.",
        "This is the moment to look honestly at what is fair: to you and to others. The sword cuts away what is excess or untrue; the scales ask what each side truly deserves. Clear agreements and plain words help. Notice where you have given too much or taken too little, and where you might owe someone an apology or an honest word.",
        "A fair decision may not please everyone. It can still let you rest."
      ]
    },
    reversed: {
      summary: "A scale tipped by bias, or a decision avoided",
      body: [
        "Reversed, the weighing goes wrong. You may be judging yourself too harshly, or someone else too kindly, or letting one side of the story stand for the whole. Feelings matter in any weighing, but they are only one weight on the scales, and facts deserve a place too.",
        "It can also show a decision put off because it would cost something. Write down both sides as honestly as you can; the answer is often already there. Being fair to yourself counts as much as being fair to others."
      ]
    },
    asTheme: "Fairness and clear judgement shape this position; what is truly due will come into view.",
    positions: {
      past: "A decision, agreement or reckoning still sets the terms of the present.",
      present: "Weigh it honestly and decide; leaving it open costs more.",
      future: "A matter may come to be settled; keep your dealings clean now."
    }
  },
  {
    cardId: "the-hanged-man",
    upright: {
      summary: "A pause that turns the world the other way up",
      body: [
        "Le Pendu hangs by one foot, calm, his hands behind his back. He is not struggling. He has stopped, and from where he hangs everything looks different.",
        "This is a time to wait, to let go of pushing, and to see the situation from the other side. What looks like delay may be gestation. Giving something up, an expectation, a habit, a need to be right, can open what effort could not. Try describing your situation as someone on the other side of it would. Turn the question round: instead of asking how to make this happen, ask what it is trying to show you while it waits.",
        "Stillness chosen freely is not defeat."
      ]
    },
    reversed: {
      summary: "Stuck without purpose, or a sacrifice that serves no one",
      body: [
        "Reversed, the pause has no point. You may be waiting out of fear, or giving more than you can afford in the hope of being repaid. Sacrifice that is quietly resented tends to keep a tally, and that tally can sour even good relationships.",
        "It can also show impatience: wriggling to get free before the new view has come. Ask what this waiting is for, and whether it is still serving you. If it is, rest into it; if not, take one step that ends it."
      ]
    },
    asTheme: "Pause and a change of perspective shape this position; the answer comes from looking differently, not trying harder.",
    positions: {
      past: "A time of waiting or letting go shifted how you see things.",
      present: "Stop pushing and look at it upside down; the new angle helps.",
      future: "A pause may be asked of you; trust that it has a purpose."
    }
  },
  {
    cardId: "death",
    upright: {
      summary: "Clearing the ground so something new can grow",
      body: [
        "In the Marseille tradition this card has a number but no name. A figure with a scythe works a dark field where heads and hands lie among new shoots. It is the harvest that ends one season so the next can begin.",
        "Something is finishing, and that is necessary. Cut away what is dead or done: an old role, a habit, a situation you have outgrown. The space you clear is where the new life comes up. Endings deserve to be honoured: you can be grateful for what something gave you and still let it go. Grief and relief can sit side by side.",
        "Transformation is rarely comfortable. It is almost always fertile."
      ]
    },
    reversed: {
      summary: "Holding on to what has already ended",
      body: [
        "Reversed, the scythe stops mid-swing. You may be keeping something alive that has already ended, out of fear of the empty field. The empty field is not nothing; it is rest before planting, and the soil needs that rest as much as you do.",
        "It can also show change happening slowly and painfully because it is resisted. Name one thing you are ready to let go, and let it go. A small, clean ending now can spare you a longer, harder one later."
      ]
    },
    asTheme: "Deep change and endings shape this position; what is cleared away makes room.",
    positions: {
      past: "An ending, chosen or not, transformed your life and made way for what followed.",
      present: "Something is ending now; help it finish cleanly and kindly.",
      future: "A season may close; prepare to plant something new."
    }
  },
  {
    cardId: "temperance",
    upright: {
      summary: "The right measure, poured between two vessels",
      body: [
        "Tempérance shows a winged figure pouring water from one vessel into another, so smoothly it seems to flow without spilling. After the clearing of XIII comes healing: mixing, adjusting, finding the right proportion. The angel does not hurry, and the water never stops moving.",
        "Blend what seemed opposed. A little of this, a little of that; patience instead of extremes. Health, calm and good timing come from steady, small adjustments. This might mean balancing work with rest, speaking with listening, or your own needs with someone else's. Look for the middle way that keeps things moving rather than the perfect answer that never arrives.",
        "You are protected by moderation now, not by holding back."
      ]
    },
    reversed: {
      summary: "Too much or too little, and no flow between",
      body: [
        "Reversed, the water spills or stops. You may be swinging between extremes, or forcing things together that need more time to mix. All or nothing can feel like strength, yet it often leaves you tired and back where you began.",
        "It can also show exhaustion from giving out without taking in. Restore the balance with one small, regular habit. Choose something gentle you can keep doing, such as a regular hour of rest, a walk, or a quiet pause between tasks, and let the flow return at its own pace."
      ]
    },
    asTheme: "Balance and healing shape this position; the right mix matters more than any single ingredient.",
    positions: {
      past: "A time of healing or finding balance steadied you.",
      present: "Adjust gently and keep things flowing; avoid extremes.",
      future: "A time of recovery or harmony may come; make room for it."
    }
  },
  {
    cardId: "the-devil",
    upright: {
      summary: "Strong desire, and the ties it makes",
      body: [
        "Le Diable stands over two small figures held by loose cords. Under the drama, this card is about energy: desire, ambition, appetite, the raw force that drives creation and can also bind. The cords look tight, but they could be slipped.",
        "Look honestly at what pulls on you. Passion and drive are not the problem; being ruled by them without noticing is. Name the attachment, a habit, a person, a fear, a reward, and you start to choose again. Be curious rather than ashamed: what does this pull give you, and what does it cost? Shame tends to tighten the cords, while honest attention loosens them.",
        "The same fire, used with open eyes, can fuel real work."
      ]
    },
    reversed: {
      summary: "Loosening the cords, or denying the pull",
      body: [
        "Reversed, a tie may be coming loose. You might be seeing a habit or bond for what it is, and finding you can step back. Freedom can feel strange at first, even a little empty; give the new space time before you fill it.",
        "It can also show the opposite: insisting you are free of something while it still steers you. Notice what you reach for when you are tired or afraid. That reaching is information, not a verdict on who you are."
      ]
    },
    asTheme: "Desire and attachment shape this position; what holds you here can be seen and loosened.",
    positions: {
      past: "A strong attachment or temptation shaped your choices.",
      present: "Name what is pulling on you; seeing it is the first step to choosing.",
      future: "A tempting offer may come; know your limits before it does."
    }
  },
  {
    cardId: "the-tower",
    upright: {
      summary: "A sudden break that lets the light in",
      body: [
        "La Maison Dieu shows a tower struck from above, its crowned top thrown off, figures tumbling out into the open air. Marseille readers often see release in it as much as ruin: walls that were too tight break, and what was shut in gets out.",
        "Something built on a weak foundation may be giving way. It can be shocking, and it can also be the end of a pretence or a confinement you had stopped noticing. Let what falls, fall, and look at what is now open. Take care of the basics while the dust settles: rest, food, the people who steady you. Big decisions can wait until you can see clearly.",
        "After the noise, there is space and fresh air."
      ]
    },
    reversed: {
      summary: "A collapse delayed, or a quieter shake-up",
      body: [
        "Reversed, the crack is there but the walls still stand. You may be propping up something that needs to come down, and the effort is costing you. Ask what you are protecting by keeping it up, and whether that could be kept safe some other way.",
        "It can also show change arriving more gently than feared. Make one honest change by choice before events make it for you. A door you open yourself is easier to walk through than a wall that falls."
      ]
    },
    asTheme: "Sudden change and release shape this position; what breaks open here frees something.",
    positions: {
      past: "An upheaval broke an old structure and changed your path.",
      present: "Something is shaking loose; let it, and step into the open.",
      future: "A surprise may break a pattern; build on firm ground now."
    }
  },
  {
    cardId: "the-star",
    upright: {
      summary: "Hope given freely, and renewal",
      body: [
        "L'Étoile kneels under a great star and seven small ones, pouring water from two jugs, onto the land and into the stream. After the shock of XVI comes openness: nothing to hide, nothing to protect, only giving and receiving.",
        "This is a card of hope, generosity and finding your place in a larger order. Let yourself be seen as you are. Give what you have without counting, and let what you need come to you. Hope here is a quiet trust that you belong, and that small acts of care add up. Spend a little time somewhere open, under the sky or in good company, and let it remind you how wide things are.",
        "A small, steady light is enough to steer by."
      ]
    },
    reversed: {
      summary: "Hope dimmed, or giving that drains you",
      body: [
        "Reversed, the star feels far away. You may doubt that things can get better, or pour yourself out until nothing is left. After a hard stretch, hope can come back slowly and shyly, and it may not look the way it used to. Notice even small signs of it: a good hour, a kind word, a plan that excites you a little.",
        "It can also show a reluctance to receive. Accept one kindness today, and let it count. Letting others give to you is part of the flow this card shows, not a debt to repay at once."
      ]
    },
    asTheme: "Hope and renewal shape this position; quiet faith carries further than effort here.",
    positions: {
      past: "A time of healing or hope renewed you after a hard stretch.",
      present: "Let hope back in, and give from what you have.",
      future: "Better days may be gathering; keep your eyes on the light."
    }
  },
  {
    cardId: "the-moon",
    upright: {
      summary: "The deep, uncertain path of the night",
      body: [
        "La Lune hangs over two dogs howling, two towers, and a pool where a crayfish climbs out of the water. It is the landscape of night: instinct, dreams, the things that move below thought. Nothing is quite as it seems by moonlight.",
        "Trust your feelings, but do not take every shadow as fact. Uncertainty is not failure; it is the path through which deep things surface. Pay attention to dreams, moods and the stories you tell in the dark. Writing them down, or talking them over with someone steady, can help you tell an intuition from a fear. Both feel urgent at night; often only one of them still makes sense in the morning.",
        "Move slowly. Morning comes."
      ]
    },
    reversed: {
      summary: "Fears loosening, or confusion growing",
      body: [
        "Reversed, the fog may be lifting: a worry seen in daylight turns out smaller than it felt. Something that kept you awake may be easing, or a misunderstanding may be coming into the open where it can finally be cleared up.",
        "It can also show confusion deepening because you will not look at it. Write down what you fear, then ask what you actually know. Separating the two gently, one line at a time, often makes the path visible again."
      ]
    },
    asTheme: "Intuition and uncertainty shape this position; feeling your way matters more than seeing clearly.",
    positions: {
      past: "A confusing or emotional time left impressions that still move you.",
      present: "Not everything is clear yet; trust your instincts and go slowly.",
      future: "A time of uncertainty may come; keep a light and a steady step."
    }
  },
  {
    cardId: "the-sun",
    upright: {
      summary: "Warmth, clarity and shared joy",
      body: [
        "Le Soleil shines on two children standing together before a low wall. After the night of XVIII comes full daylight: things are seen plainly, and warmth is shared. Many Marseille readers see friendship and partnership here as much as success.",
        "This is a good time to be open, generous and glad. Work done together, honest affection, simple pleasures, they all thrive now. Let yourself enjoy what is going well. Say thank you out loud, share the good news, invite someone in. Joy grows when it is spoken and shared, and it gives you strength for the days that are less bright.",
        "What you build in this light is built in good company."
      ]
    },
    reversed: {
      summary: "Joy clouded, or brightness that dazzles",
      body: [
        "Reversed, the sun is behind a cloud. Joy may feel out of reach, or something good may be overlooked because you expected more. Look for what is quietly working, even if it is smaller than you hoped; warmth often returns through small things first.",
        "It can also show over-confidence: too much light and not enough shade. Share the warmth, and stay honest about what still needs work. Real brightness can sit alongside doubt and rest without losing any of its glow."
      ]
    },
    asTheme: "Clarity, joy and companionship shape this position; things go well when shared.",
    positions: {
      past: "A bright, happy time or a good friendship gave you warmth you still carry.",
      present: "Enjoy what is good and share it; clarity is with you.",
      future: "Brighter days may be ahead; keep good people close."
    }
  },
  {
    cardId: "judgement",
    upright: {
      summary: "A call that wakes you to something new",
      body: [
        "Le Jugement shows an angel sounding a trumpet over figures rising from the earth. It is a summons: to wake up, to answer, to become who you are ready to be. What has been sleeping stirs.",
        "Listen for the call in your life now: a vocation, a decision you can no longer put off, a part of yourself asking to be lived. Answering may mean leaving an old identity behind. It can also mean forgiving an earlier version of yourself, so you are free to move on. Ask what you would do if you trusted that you were ready, and take one step in that direction.",
        "This is renewal by choice, not by chance."
      ]
    },
    reversed: {
      summary: "A call ignored, or a harsh verdict on yourself",
      body: [
        "Reversed, the trumpet sounds and you turn away. You may sense what you are being called to and be afraid of it. Fear of change, or of what others might think, can make it easier to stay asleep. The call often comes back, more quietly, until you are ready to listen.",
        "It can also show judging yourself or others too severely. Hear the call with kindness; awakening does not require punishment. Mistakes can be learned from and set down; you do not have to carry them into the new chapter."
      ]
    },
    asTheme: "Awakening and a calling shape this position; something asks to be answered.",
    positions: {
      past: "A wake-up moment or a calling changed the direction of your life.",
      present: "You are being called forward; answer, even if softly.",
      future: "A turning point may come; be ready to say yes to who you are becoming."
    }
  },
  {
    cardId: "the-world",
    upright: {
      summary: "Completion, and the whole picture",
      body: [
        "Le Monde closes the trumps: a dancing figure inside a wreath, with four living creatures at the corners. Everything has found its place. A long journey reaches its fulfilment, and the world opens.",
        "Recognise what you have completed, and let yourself feel whole in it. This is a time of achievement, integration and wider horizons; travel, recognition or a sense of belonging may come with it. Take a moment to look back over the whole journey, the hard parts as well as the bright ones, and see how each played its part. Celebrate before you rush on to the next thing.",
        "Every completion is also a threshold. Le Mat is waiting to set out again."
      ]
    },
    reversed: {
      summary: "Almost there, or unwilling to close the circle",
      body: [
        "Reversed, the circle is not quite closed. A last step may be missing, or you may hesitate to finish because finishing means change. Loose ends can drain more energy than a whole new project; tying one off may free you more than you expect.",
        "It can also show a success that does not feel complete inside. Name what is still open, and give it its ending. Sometimes what is missing is a moment to rest and take in what you have already done."
      ]
    },
    asTheme: "Completion and wholeness shape this position; a chapter comes to its full close.",
    positions: {
      past: "You completed something important, and it still underpins who you are.",
      present: "You are near the end of a cycle; finish it well and celebrate.",
      future: "A goal may be reached; think about what the next journey will be."
    }
  }
];
