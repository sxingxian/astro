import { isMarseille, type CardDeck } from "@astro/cards";
import { useEffect, useState, type ReactNode } from "react";
import type { PickedCard } from "@/lib/draw/client";
import { useMarseilleArt } from "../marseille";
import { useOracle } from "../oracle";
import { useSession } from "../session";
import { useHold } from "../Whole";

type Parts = typeof import("./faceParts");
export interface Faces {
  /** A picked card on its place, with its flight and flip. */
  Card: Parts["PickedCard"];
  /** The card's face at its full size (128 × 216). */
  face: (c: Pick<PickedCard, "cardId" | "orientation">) => ReactNode;
  /** "The Star" or "The Star, reversed". */
  name: (c: Pick<PickedCard, "cardId" | "orientation">) => string;
}

/** The faces of the deck being drawn from; null until they're here. A failed download goes to the error screen. */
export function useFaces(deck: CardDeck | "oracle" | undefined): Faces | null {
  const { t } = useSession();
  const oracleDeck = deck === "oracle" || deck === "astro_oracle";
  const marseille = Boolean(deck && !oracleDeck && isMarseille(deck as CardDeck));
  const [parts, setParts] = useState<Parts | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    import("./faceParts").then((p) => live && setParts(p), (e: unknown) => live && setFailed(e ?? new Error("faces")));
    return () => void (live = false);
  }, []);
  const art = useMarseilleArt(marseille);
  const oracle = useOracle(oracleDeck);
  const waiting = !parts || (marseille && !art) || (oracleDeck && !oracle);
  useHold(deck !== undefined && waiting);
  if (failed) throw failed;
  if (!deck || waiting) return null;
  return {
    Card: parts.PickedCard,
    face: (c) =>
      oracle ? <oracle.Face id={c.cardId} size="md" locale={t.locale} />
      : <parts.CardFace id={c.cardId} size="md" reversed={c.orientation === "reversed"} locale={t.locale} deck={parts.deckFace(t, deck as CardDeck, c.cardId, art ?? undefined)} />,
    name: (c) => {
      const name = oracle ? parts.oracleName(c.cardId, t.locale) : parts.cardName(c.cardId, t.locale);
      return c.orientation === "reversed" ? t("app.card.reversed_title", { name }) : name;
    }
  };
}
