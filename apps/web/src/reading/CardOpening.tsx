import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { hero } from "../world/hero";

/** How many letters must fit on one line (a Chinese character is about two wide): sizes the card's name. */
export function nameWidth(name: string): number {
  const wide = (s: string) => [...s].reduce((n, c) => n + (/[⺀-鿿豈-﫿]/.test(c) ? 1.8 : 1), 0);
  const all = wide(name);
  return Math.max(4, all <= 9 ? all : Math.max(...name.split(" ").map(wide)));
}

/**
 * A one-card reading's opening (Horizon with C's reading, owner 24 Dec): the card large in front of the whole glass
 * world, off to the right, and its name very large. The world is placed by `open-world` and moves with the page.
 */
export function CardOpening({ face, name, aside, above, children }: { face: ReactNode; name: string; aside: ReactNode; above?: ReactNode; children: ReactNode }) {
  const world = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (world.current) hero.set({ edge: world.current, light: card.current, cool: true, glow: () => 0.93 });
    return () => hero.set(null);
  }, []);
  return (
    <section className="open" aria-labelledby="card-h">
      <span ref={world} aria-hidden="true" className="open-world" />
      <div className="open-aside">{aside}</div>
      <div ref={card} className="open-card"><span className="sway"><span><span className="picked-art">{face}</span></span></span></div>
      <div className="open-words">
        {above}
        <h1 id="card-h" data-long={name.length > 12 || undefined} style={{ "--fit": nameWidth(name) } as CSSProperties}>{name}</h1>
        {children}
      </div>
    </section>
  );
}
