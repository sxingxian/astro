import { CardBack } from "@astro/ui";
import { gsap } from "gsap";
import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import type { Pose } from "@/components/draw/FanPicker";

/**
 * A picked card on its place (owner, 24 Dec: "i want the flip effect when the card is picked"): it flies up from where it
 * stood in the fan, turns over in 3D with a burst of light once Astro has saved the pick and sent its face, and settles.
 * About 1.25 s. Without `from` (coming back to a draw, or motion turned off) it's simply there.
 */
export function PickedCard({ ref, from, face, oracle, onUp, onGlow }: { ref?: Ref<HTMLDivElement>; from: Pose | null; face: ReactNode | null; oracle: boolean; onUp: () => void; /** The light behind it, 1 being Today's: it swells as the card turns. */ onGlow: (glow: number) => void }) {
  const flight = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const left = useRef(0);
  const up = useRef(onUp);
  up.current = onUp;
  const glow = useRef(onGlow);
  glow.current = onGlow;
  const ready = face !== null;

  useLayoutEffect(() => {
    const el = flight.current;
    if (!from || !el) return;
    left.current = performance.now();
    glow.current(0.12);
    const r = el.getBoundingClientRect();
    const fly = gsap.fromTo(
      el,
      { x: from.x - (r.left + r.width / 2), y: from.y - (r.top + r.height / 2), rotation: from.angle, scale: from.width / r.width },
      { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.78, ease: "power3.out" }
    );
    return () => void fly.revert();
  }, [from]);

  useLayoutEffect(() => {
    if (!ready) return;
    if (!from) {
      glow.current(1.13);
      return up.current();
    }
    const tl = gsap.timeline({ onUpdate: () => glow.current(1.13 * Math.min(1, tl.time() / 0.3) + 1.7 * Math.sin(Math.PI * Math.min(1, tl.time() / 0.82))), delay: Math.max(0, 0.22 - (performance.now() - left.current) / 1000) });
    tl.to(turn.current, { rotationY: 180, duration: 0.82, ease: "back.inOut(1.15)" }, 0)
      .to(turn.current, { scale: 1.14, y: -14, rotationX: 9, duration: 0.41, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0)
      .fromTo(flash.current, { opacity: 0, scale: 0.55 }, { opacity: 0.95, scale: 1.3, duration: 0.41, ease: "power2.in", yoyo: true, repeat: 1 }, 0)
      .fromTo(turn.current, { "--sheen": "-80%" }, { "--sheen": "180%", duration: 0.62, ease: "none" }, 0.5)
      .call(() => up.current(), [], 0.5);
    return () => void tl.revert();
  }, [ready, from]);

  return (
    <div ref={ref} className="picked" data-still={!from || undefined}>
      <div ref={flight} className="picked-flight">
        <div ref={flash} aria-hidden="true" className="picked-flash" />
        <div ref={turn} className="picked-turn">
          <span className="picked-side"><span className="picked-art">{oracle ? <span aria-hidden="true" className="oracle-back" /> : <CardBack />}</span></span>
          <span className="picked-side picked-face"><span className="picked-art">{face}</span></span>
        </div>
      </div>
    </div>
  );
}
