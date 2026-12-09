import { gsap } from "gsap";

/**
 * The opening: the three ways come in on load, then the words; the tarot card back bobs and follows the pointer; as the
 * page scrolls on, the words lift and fade and the three ways drift apart (guidance card left, chart right, card up).
 * Every part is optional, so the service pages (which have none of it) can call this too.
 */
export function buildHero(root: HTMLElement, reduced: boolean) {
  const card = root.querySelector('[data-anim="hero-card"]');
  const lines = gsap.utils.toArray<HTMLElement>('[data-anim="hero-line"]', root);
  const intro = gsap.utils.toArray<HTMLElement>('[data-anim="hero-intro"]', root);
  const ways = gsap.utils.toArray<HTMLElement>('[data-anim="hero-way"]', root);
  const top = root.querySelector<HTMLElement>("#top");

  if (reduced) {
    const parts = [...ways, ...intro, ...lines];
    if (parts.length) gsap.from(parts, { opacity: 0, duration: 0.4, ease: "none" });
    return;
  }

  const tl = gsap.timeline({ defaults: { ease: "astroOut" } });
  if (ways.length) tl.from(ways, { opacity: 0, y: 36, duration: 1.1, stagger: 0.1 }, 0.1);
  if (lines.length) tl.from(lines, { yPercent: 110, duration: 1.1, stagger: 0.12 }, 0.3);
  if (intro.length) tl.from(intro, { opacity: 0, y: 24, duration: 1, stagger: 0.08 }, 0.2);
  // Depth comes from the parent's CSS perspective. Never tween transformPerspective here: a `from` animates it
  // towards 0, and a few-pixel perspective blows the card up to fill the screen.
  if (card) {
    tl.from(card, { opacity: 0, y: 40, rotationY: -60, rotationX: 12, duration: 1.5 }, 0.25);
    gsap.to(card, { y: -12, duration: 3.6, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.8 });
  }

  if (top) {
    const scroll = { trigger: top, start: "top top", end: "bottom top", scrub: true };
    const drift = (sel: string, vars: gsap.TweenVars) => {
      const el = top.querySelector(`[data-anim="${sel}"]`);
      if (el) gsap.to(el, { ...vars, ease: "none", scrollTrigger: scroll });
    };
    drift("hero-out", { opacity: 0.1, y: -90 });
    drift("hero-guide", { x: -110, y: -40, rotation: -10, opacity: 0.5 });
    drift("hero-tarot", { y: -110 });
    drift("hero-chart", { x: 110, y: -40, rotation: 10, opacity: 0.5 });
  }

  // Slow-turning decorative orbits (the closing section's).
  gsap.utils.toArray<HTMLElement>(".orbit", root).forEach((orbit, i) => {
    gsap.to(orbit, { rotation: i % 2 ? -360 : 360, duration: i % 2 ? 360 : 240, ease: "none", repeat: -1 });
  });

  if (card && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const rx = gsap.quickTo(card, "rotationX", { duration: 0.7, ease: "astroOut" });
    const ry = gsap.quickTo(card, "rotationY", { duration: 0.7, ease: "astroOut" });
    const onMove = (e: PointerEvent) => {
      ry((e.clientX / window.innerWidth - 0.5) * 16);
      rx(-(e.clientY / window.innerHeight - 0.5) * 12);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }
}
