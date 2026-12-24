"use client";

import { CardBack } from "@astro/ui";
import { useEffect, useState, type ReactNode } from "react";

type Phase = "back" | "lifting" | "flipped" | "landed";

/**
 * Shows the back, then turns to the face once on load: lift, turn, then the gold glow settles. For the cards of a paid
 * reading, which a reader may have picked; cards someone picks themselves turn over as they're picked (PickedCard).
 * Reduced motion gets a short crossfade instead (globals.css).
 */
export function FlipCard({ children, width, height, delay = 0 }: { children: ReactNode; width: number; height: number; delay?: number }) {
  const [phase, setPhase] = useState<Phase>("back");
  useEffect(() => {
    const timers = [
      window.setTimeout(() => setPhase("lifting"), 120 + delay),
      window.setTimeout(() => setPhase("flipped"), 260 + delay),
      window.setTimeout(() => setPhase("landed"), 780 + delay)
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [delay]);
  const cls = ["flip", phase === "lifting" && "is-lifting", (phase === "flipped" || phase === "landed") && "is-flipped", phase === "landed" && "is-landed"].filter(Boolean).join(" ");
  return (
    <div className={cls} style={{ width, height }}>
      <div className="flip-inner">
        <div className="flip-side flip-back" aria-hidden="true"><CardBack /></div>
        <div className="flip-side flip-face">{children}</div>
      </div>
    </div>
  );
}
