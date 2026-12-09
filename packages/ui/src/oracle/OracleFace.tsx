import { oracleCard, oracleName, type OracleSet } from "@astro/cards";
import type { CSSProperties } from "react";
import { oracleArt } from "./art";

/** Each set's sign, in a 12 × 12 box: sun, crescent, four-point star, ring. */
export const SET_SIGNS: Readonly<Record<OracleSet, string>> = {
  suns: "M6 3.6a2.4 2.4 0 1 0 .01 0z M6 .5v1.6 M6 9.9v1.6 M.5 6h1.6 M9.9 6h1.6",
  moons: "M8 1.6a4.6 4.6 0 1 0 0 8.8a3.6 3.6 0 0 1 0-8.8z",
  stars: "M6 1l1.3 3.7L11 6 7.3 7.3 6 11 4.7 7.3 1 6l3.7-1.3z",
  orbits: "M.8 6a5.2 2.4 0 1 0 10.4 0a5.2 2.4 0 1 0-10.4 0z"
};

interface Props {
  id: string;
  /** lg/md/sm match the tarot faces; xs is a chip-sized card with no name (Journal, Patterns). */
  size?: "lg" | "md" | "sm" | "xs";
  locale?: "en" | "zh";
  className?: string;
  style?: CSSProperties;
}

const sizes = {
  lg: { box: "w-[104px] h-[176px] px-2 py-3", glyph: 60, sign: 12, name: "text-[10px]" },
  md: { box: "w-[128px] h-[216px] px-2.5 py-4", glyph: 74, sign: 14, name: "text-[11px]" },
  sm: { box: "w-[92px] h-[150px] px-1.5 py-2.5", glyph: 48, sign: 10, name: "text-[8px]" },
  xs: { box: "w-[30px] h-[48px] p-1", glyph: 18, sign: 0, name: "" }
} as const;

/**
 * An Astro Oracle card face: a night face with a gold border and trim (oracle faces are dark, tarot faces light), the
 * set's sign, one gold line drawing with its planet, and the name. Always upright. The drawing is path data from
 * `oracleArt`, rendered as a path's `d`: no markup is injected.
 */
export function OracleFace({ id, size = "md", locale = "en", className = "", style }: Props) {
  const card = oracleCard(id);
  const art = oracleArt[id]!;
  const name = oracleName(id, locale);
  const s = sizes[size];
  return (
    <div role="img" aria-label={name} className={`oracle-face ${s.box} ${className}`} style={style} data-size={size}>
      {s.sign ? (
        <svg width={s.sign} height={s.sign} viewBox="0 0 12 12" aria-hidden="true" className="oracle-sign">
          <path d={SET_SIGNS[card.set]} fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
      <svg width={s.glyph} height={s.glyph} viewBox="0 0 64 64" aria-hidden="true">
        <path d={art.d} fill="none" stroke="var(--astro-gold)" strokeWidth={size === "xs" ? 2.6 : 1.4} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={art.planet[0]} cy={art.planet[1]} r={size === "xs" ? 4 : 2.8} fill="var(--astro-gold)" />
      </svg>
      {s.name ? <span className={`oracle-name ${s.name}`}>{name}</span> : null}
    </div>
  );
}

/** The back of an Astro Oracle card: the tarot back's orbit with the four set signs around it. */
export function OracleBack({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" className={`oracle-back ${className}`} style={style} />;
}
