"use client";

import { CardBack } from "@astro/ui";
import { useEffect, useState, type ReactNode } from "react";
import { FlipSparks } from "./FlipSparks";

/** Sent by the reading page's Skip button: every card still turning lands at once. */
export const FLIP_SKIP_EVENT = "astro:flip-skip";

/** The longest a flip takes from its start (lift 140 ms + turn 520 ms + glow 480 ms), for the Skip button. */
export const FLIP_MS = 1140;

type Phase = "back" | "lifting" | "flipped" | "landed";

/**
 * Shows the back, then turns to the face once on load: lift, turn, then the gold glow settles (liquid glass reading,
 * 6 Dec). `sparks` throws a small burst of sparks as this card turns (one card per reading). Reduced motion gets a short
 * crossfade instead (globals.css), and no sparks.
 */
export function FlipCard({ children, width, height, delay = 0, sparks = false, landed = false, oracle = false }: { children: ReactNode; width: number; height: number; delay?: number; sparks?: boolean; landed?: boolean; oracle?: boolean }) {
  // `landed`: already turned (the full-screen reveal showed it), so it starts face up with no animation.
  const [phase, setPhase] = useState<Phase>(landed ? "landed" : "back");
  const [instant, setInstant] = useState(landed);
  useEffect(() => {
    if (landed) return;
    const timers = [
      window.setTimeout(() => setPhase("lifting"), 120 + delay),
      window.setTimeout(() => setPhase("flipped"), 260 + delay),
      window.setTimeout(() => setPhase("landed"), 780 + delay)
    ];
    const skip = () => {
      timers.forEach((t) => window.clearTimeout(t));
      setInstant(true);
      setPhase("landed");
    };
    window.addEventListener(FLIP_SKIP_EVENT, skip);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener(FLIP_SKIP_EVENT, skip);
    };
  }, [delay, landed]);
  const turned = phase === "flipped" || phase === "landed";
  const cls = ["flip", phase === "lifting" && "is-lifting", turned && "is-flipped", phase === "landed" && "is-landed", instant && "is-instant"].filter(Boolean).join(" ");
  return (
    <div className={cls} style={{ width, height }}>
      <div className="flip-inner">
        <div className="flip-side flip-back" aria-hidden="true">{oracle ? <div className="oracle-back size-full" /> : <CardBack />}</div>
        <div className="flip-side flip-face">{children}</div>
      </div>
      {sparks && turned && !instant ? <FlipSparks width={width} height={height} /> : null}
    </div>
  );
}
