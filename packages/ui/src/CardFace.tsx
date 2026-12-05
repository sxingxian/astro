import { cardName, getCard } from "@astro/cards";
import type { CSSProperties } from "react";
import { glyphFor } from "./glyphs";

interface Props {
  id: string;
  size?: "lg" | "md" | "sm";
  label?: string;
  /** Turns the whole card upside down, as a reversed card lies on the table. */
  reversed?: boolean;
  /** Shown under a reversed card, outside it, so it's never upside down. */
  reversedLabel?: string;
  className?: string;
  style?: CSSProperties;
  /** The language of the card's name. */
  locale?: "en" | "zh";
  /**
   * A Marseille card: its printed number and title (null when untitled, as XIII is), and for Astro Marseille its
   * drawing (`art`, as below). Without a drawing the card is from a physical Medieval Feathers deck and gets the quill.
   */
  deck?: { numeral: string; title: string | null; art?: string };
  /** An Astro Marseille drawing: only ever a value from `marseilleArt`, which replaces the glyph. */
  art?: string;
}

const sizes = {
  lg: { box: "w-[104px] h-[176px] px-2 py-3.5", num: "text-[15px]", glyph: 58, name: "text-[17px]", sub: "text-[10px]" },
  md: { box: "w-[128px] h-[216px] px-2.5 py-4", num: "text-base", glyph: 64, name: "text-lg", sub: "text-[11px]" },
  sm: { box: "w-[92px] h-[150px] px-1.5 py-2.5", num: "text-[10px]", glyph: 36, name: "text-sm", sub: "text-[9px]" }
} as const;

// A plain quill, the same for every card: marks a card from the person's Medieval Feathers deck (no deck artwork).
const FEATHER = "M17 3c-6 1-10 6-11 13l-2 5M6 16c3 0 7-2 9-6M9 11c2 0 4-1 5-3";

export function CardFace({ id, size = "md", label, reversed = false, reversedLabel, className = "", style, locale = "en", deck, art: artProp }: Props) {
  const card = getCard(id);
  const art = artProp ?? deck?.art;
  const astro = cardName(id, locale);
  // A deck title leads, with Astro's name underneath; without one the card reads as Astro's.
  const title = deck?.title && deck.title !== astro ? deck.title : null;
  const name = title ? `${title}, ${astro}` : astro;
  const s = sizes[size];
  const face = (
    <div
      role="img"
      aria-label={reversed ? `${name}${locale === "zh" ? "，逆位" : ", reversed"}` : name}
      className={`card-face ${s.box} ${className}`}
      style={reversed ? { ...style, transform: "rotate(180deg)" } : style}
      data-reversed={reversed || undefined}
    >
      <span className={`card-num ${s.num}`}>{label ?? deck?.numeral ?? card.numeral}</span>
      {deck && !art ? (
        <svg className="card-mark" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path d={FEATHER} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ) : null}
      {art ? (
        // The strings in marseilleArt are fixed code checked by test/marseille.test.ts, never user text.
        <svg width={s.glyph} height={s.glyph * 1.25} viewBox="0 0 160 200" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
      ) : (
        <svg width={s.glyph} height={s.glyph} viewBox="0 0 64 60" aria-hidden="true">
          <path d={glyphFor(card.id, card.suit)} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span className={`w-full text-balance font-display font-semibold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere] ${s.name}`}>{title ?? astro}</span>
      {title ? <span className={`-mt-1 w-full text-balance leading-tight opacity-70 ${s.sub}`}>{astro}</span> : null}
    </div>
  );
  if (!reversed || !reversedLabel) return face;
  return (
    <figure className="card-figure">
      {face}
      <figcaption className="card-reversed">{reversedLabel}</figcaption>
    </figure>
  );
}
