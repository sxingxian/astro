import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/** A scene holds still while it plays only on a wide screen, and only when the whole section fits the window. */
function pinIfFits(section: HTMLElement, desktop: boolean) {
  return desktop && section.offsetHeight <= window.innerHeight * 0.95;
}

/** Scroll-tied scene: plays forwards and backwards with the scroll bar, held in place on desktop when it fits. */
function scene(section: HTMLElement, desktop: boolean) {
  const pin = pinIfFits(section, desktop);
  return gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: pin
      ? { trigger: section, start: "center center", end: "+=70%", pin: true, scrub: 0.6 }
      : { trigger: section, start: "top 75%", end: "center 45%", scrub: 0.6 }
  });
}

/**
 * The ways to read (desktop only: phones show each step's own picture). The picture holds still (CSS sticky) while the
 * four steps scroll past. The Star turns edge-on and comes back as an oracle card; the oracle card turns and comes
 * back as the guidance card; the guidance card shrinks into the centre and the twelve palaces fly out of it into the
 * chart; the centre fills in. The step being read is marked on the section (data-step), which lights its dot and words.
 */
export function buildWays(root: HTMLElement) {
  const section = root.querySelector<HTMLElement>("#ways");
  const steps = section?.querySelector<HTMLElement>(".ways-steps");
  if (!section || !steps) return;
  const q = (name: string) => section.querySelector<HTMLElement>(`[data-anim="${name}"]`);
  const cells = gsap.utils.toArray<HTMLElement>('[data-anim="ways-cell"]', section).sort((a, b) => Number(a.dataset.ring) - Number(b.dataset.ring));
  const centre = q("ways-cell-centre");
  const tarot = q("ways-tarot");
  const oracle = q("ways-oracle");
  const guide = q("ways-guide");
  const chart = q("ways-chart");
  const orbit = q("ways-orbit");

  // Where each palace starts: on top of the centre, small.
  const size = cells[0]?.offsetWidth ?? 80;
  const fromCentre = (el: HTMLElement) => ({ x: (2.5 - Number(el.dataset.col)) * size, y: (2.5 - Number(el.dataset.row)) * size });

  // The chart's frame stays hidden until step 3; it sits on top of the two cards, so a visible empty frame would cover them.
  gsap.set([oracle, guide], { rotationY: -90, opacity: 0 });
  gsap.set(chart, { opacity: 0 });
  cells.forEach((c) => gsap.set(c, { ...fromCentre(c), scale: 0.15, opacity: 0 }));
  gsap.set(centre, { opacity: 0 });

  // Each step sits centred at about 12%, 37%, 62% and 87% of the scroll, so each change finishes before its step is centred.
  const setStep = (p: number) => (section.dataset.step = p < 0.25 ? "1" : p < 0.5 ? "2" : p < 0.75 ? "3" : "4");
  const tl = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: { trigger: steps, start: "top 45%", end: "bottom 55%", scrub: 0.6, onUpdate: (self) => setStep(self.progress) }
  });
  tl.to(orbit, { rotation: 60, transformOrigin: "50% 50%", duration: 1 }, 0)
    .to(tarot, { rotationY: 90, scale: 0.96, opacity: 0, ease: "power2.in", duration: 0.07 }, 0.18)
    .to(oracle, { rotationY: 0, opacity: 1, ease: "power2.out", duration: 0.07 }, 0.25)
    .to(oracle, { rotationY: 90, scale: 0.96, opacity: 0, ease: "power2.in", duration: 0.07 }, 0.43)
    .to(guide, { rotationY: 0, opacity: 1, ease: "power2.out", duration: 0.07 }, 0.5)
    .to(guide, { scale: 0.25, opacity: 0, ease: "power2.in", duration: 0.05 }, 0.68)
    .to(chart, { opacity: 1, ease: "power2.out", duration: 0.05 }, 0.71);
  cells.forEach((c, i) => tl.to(c, { x: 0, y: 0, scale: 1, opacity: 1, ease: "power3.out", duration: 0.06 }, 0.71 + i * 0.008));
  tl.to(centre, { opacity: 1, duration: 0.04 }, 0.82);

  return () => {
    delete section.dataset.step;
    section.dataset.step = "1";
  };
}

/** Tarot: a card slides in beside the deck, the picked card turns over, then the clarifier turns to reversed. */
export function buildTarot(root: HTMLElement, desktop: boolean) {
  const section = root.querySelector<HTMLElement>("#tarot");
  if (!section) return;
  const q = (name: string) => section.querySelector(`[data-anim="${name}"]`);
  const tl = scene(section, desktop);
  tl.from(q("tarot-fan"), { x: 150, rotation: 8, ease: "power3.out", duration: 0.3 }, 0)
    .from(q("tarot-flip"), { rotationY: 180, y: 40, ease: "power2.inOut", duration: 0.45 }, 0.1)
    .from(q("tarot-rev"), { rotation: -180, opacity: 0.3, ease: "power2.inOut", duration: 0.4 }, 0.45);
}

/** Guidance card: the theme card arrives first, the tarot rises, the advice card arrives last, as a reading goes. */
export function buildGuidance(root: HTMLElement, desktop: boolean) {
  const section = root.querySelector<HTMLElement>("#guidance");
  if (!section) return;
  const tl = gsap.timeline({ defaults: { ease: "power3.out" }, scrollTrigger: { trigger: section, start: "top 75%", end: "center 50%", scrub: 0.6 } });
  const theme = section.querySelector('[data-anim="guide-theme"]');
  const tarot = section.querySelectorAll('[data-anim="guide-tarot"]');
  const advice = section.querySelector('[data-anim="guide-advice"]');
  const dx = desktop ? 120 : 60;
  tl.from(theme, { x: -dx, rotation: -10, opacity: 0, duration: 0.4 }, 0)
    .from(tarot, { y: 40, opacity: 0, duration: 0.3, stagger: 0.08 }, 0.3)
    .from(advice, { x: dx, rotation: 10, opacity: 0, duration: 0.4 }, 0.6);
}

/** Zi Wei: the twelve palaces light up around the chart, starting at Life, then the centre shows the timing. */
export function buildZiwei(root: HTMLElement, desktop: boolean) {
  const section = root.querySelector<HTMLElement>("#ziwei");
  if (!section) return;
  const cells = gsap.utils.toArray<HTMLElement>('[data-anim="zw-cell"]', section).sort((a, b) => Number(a.dataset.ring) - Number(b.dataset.ring));
  const centre = section.querySelector('[data-anim="zw-cell-centre"]');
  if (!cells.length) return;
  const tl = scene(section, desktop);
  tl.from(cells, { opacity: 0.08, duration: 0.12, stagger: 0.05 }, 0);
  if (centre) tl.from(centre, { opacity: 0, y: 16, duration: 0.15 }, 0.66);
}

/** Recalculate pinned scenes once fonts and the starfield have settled the page's height. */
export function refreshSoon() {
  const id = window.setTimeout(() => ScrollTrigger.refresh(), 600);
  return () => window.clearTimeout(id);
}
