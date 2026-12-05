import type { Meaning } from "./types";

/**
 * Astro's own meanings for the two extra trumps of the Medieval Feathers deck, written from the general symbolism of
 * a lightning strike and of the person asking (owner-approved, 5 Dec 2026), never from the deck's guidebook.
 */
export const extras: Meaning[] = [
  {
    cardId: "la-foundre",
    upright: {
      summary: "A flash of insight that changes the air at once",
      body: [
        "La Foundre is the strike itself: a sudden charge of energy between sky and ground. Where La Maison Dieu shows a structure breaking, La Foundre is the spark, the moment something becomes clear all at once. An idea lands, a truth is seen, a stuck situation is jolted into motion.",
        "Act while the charge is fresh. Write down the insight, make the call, take the step it showed you. Lightning does not repeat itself in the same way, and its gift is timing. A thought that seemed impossible yesterday can look obvious today; trust the change in how you see it, even if nothing around you has moved yet.",
        "What feels like a shock may simply be the end of waiting."
      ]
    },
    reversed: {
      summary: "Energy without an outlet, or a warning ignored",
      body: [
        "Reversed, the charge builds with nowhere to go. You may feel tense and restless, sensing that something needs to change without knowing what. Small irritations can flare out of proportion, because the real pressure has not found its way out yet. Give that energy a safe channel: movement, honest words, one decision you have been putting off.",
        "It can also show a flash of clarity brushed aside because it was inconvenient. Go back to the thought you dismissed; it may have been the point. The storm passes more gently when you stop pretending you did not see the lightning."
      ]
    },
    asTheme: "Sudden insight and charged energy shape this position; one clear moment changes the course.",
    positions: {
      past: "A flash of understanding, or a sudden event, changed everything after it.",
      present: "Something has just become clear; act on it while it is bright.",
      future: "A sudden opening may come; be ready to move quickly."
    }
  },
  {
    cardId: "le-consultant",
    upright: {
      summary: "You, at the centre of your own question",
      body: [
        "Le Consultant stands for the person who asks. When this card appears, the reading turns to face you: your choices, your part, your power to act. Whatever the question was about, the answer runs through you, and the other cards describe the ground you are standing on.",
        "Take your place in the story. Instead of asking what others might do or what comes to you next, ask what you want and what you are willing to do. Your presence and attention are the strongest cards on the table. Notice where you already have more choice than you have been admitting, and start there, with one small and deliberate step.",
        "In the position where it falls, read it as \"this part is yours to shape\"."
      ]
    },
    reversed: {
      summary: "Lost in other people's stories, or carrying too much alone",
      body: [
        "Reversed, you may have stepped out of your own life, waiting for others to decide, or seeing yourself only through their eyes. Your question may really be about someone else, and the reading gently hands it back. Ask what you can do from where you stand, rather than what they should do.",
        "It can also show the opposite: taking on everything as if it all depends on you. Find the part that is truly yours, and let the rest go back to its owners. Being central to your life does not mean being responsible for every outcome in it."
      ]
    },
    asTheme: "Your own agency shapes this position; the outcome depends on how you show up.",
    positions: {
      past: "A time when you stood up for yourself, or failed to, still shapes where you are.",
      present: "This is about you; step forward and take your part.",
      future: "A moment will come that asks you to act for yourself; know what you want."
    }
  }
];
