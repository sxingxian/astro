// Every card Telegram can show, as the app draws it: Astro's deck and Astro Marseille, upright and reversed.
// Rendered by scripts/render-cards.mjs only; never built into the app (vite builds index.html alone).
import "../../src/styles.css";
import { deckCards, DRAW_DECKS } from "@astro/cards";
import { catalogue, defaultFor, type AppKey } from "@astro/copy";
import { marseilleArt } from "@astro/ui/marseille";
import { CardFace } from "@astro/ui";
import { deckFace } from "@/lib/deck";
import { createRoot } from "react-dom/client";

// The default English wording: a card's printed Marseille title. Owner overrides aren't used for these images.
const t = (key: AppKey) => defaultFor(catalogue[key], "en");

function Cards() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 24, padding: 24 }}>
      {DRAW_DECKS.flatMap((deck) =>
        deckCards(deck).flatMap((c) =>
          [false, true].map((reversed) => (
            <div key={`${deck}/${c.id}/${reversed}`} data-card={`${deck}/${c.id}${reversed ? "-r" : ""}`} style={{ padding: 16, background: "#06080F" }}>
              <CardFace id={c.id} size="md" reversed={reversed} deck={deckFace(t, deck, c.id, marseilleArt)} />
            </div>
          ))
        )
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Cards />);
document.fonts.ready.then(() => document.body.setAttribute("data-ready", "1"));
