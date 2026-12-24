import { useEffect, useRef } from "react";
import { hero } from "./hero";
import { holdTo, placeWorld } from "./place";
import type { Paint, PaintSky } from "./paint";

/** How finely it's drawn, in pixels per CSS pixel: a device that can't keep up steps down, and only then gets the plain world. */
const SHARP = [1.5, 1, 0.75, 0.5];

/**
 * The glass world (Horizon, owner 24 Dec): one for the whole app, so it glides between screens instead of starting again.
 * It stands in front of the page, which sets behind it as you scroll, and the phone menu sits on it. Decoration only.
 * A plain CSS world shows first and stays where WebGL is missing; the living one is drawn over it once its code is in.
 * Behind the page, its sky: stars that twinkle, and rings of light around a whole world. All of it moves as in the
 * approved mockup, except for people who turned motion off.
 */
export function World({ away }: { away: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const heaven = useRef<HTMLCanvasElement>(null);
  const gone = useRef(away);
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    gone.current = away;
    wake.current();
  }, [away]);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let paint: Paint | null = null;
    let sky: PaintSky | null = null;
    const root = document.documentElement;
    let live = true;
    let frame = 0;
    let last = 0;
    let painted = 0;
    let slow = 0;
    let tier = 0;
    let warm = hero.get()?.cool ? 0 : 1;
    let dial = 0;
    const wanted = () => (gone.current && !hero.get() ? 0 : 1); // `away` screens show it only where they ask for it
    let shownNow = wanted();
    let risen = hero.get() ? 1 : 0;
    let heroTop = 0;
    let orb: { x: number; y: number; r: number } | null = null;
    let lit = 0;
    let leaves = gone.current;
    let settled = "";
    const safeArea = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom")) || 0;
    let inset = safeArea();

    const giveUp = () => {
      paint = sky = null;
      delete root.dataset.sky;
      if (canvas.current) canvas.current.style.opacity = "0";
      if (plain.current) plain.current.style.opacity = "1";
    };
    const draw = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      const h = hero.get();
      // Ease towards where this screen wants the world; people who turned motion off get it there at once.
      const k = calm.matches ? 1 : 1 - Math.exp(-dt / 190);
      const step = (from: number, to: number) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * k);
      const show = wanted();
      shownNow = step(shownNow, show);
      risen = step(risen, h ? 1 : 0);
      // Leaving a screen, the world sets off from where it stood there.
      if (h) {
        const e = h.edge.getBoundingClientRect();
        heroTop = e.top + window.scrollY;
        orb = e.width ? { x: e.left + e.width / 2, y: e.top + e.height / 2, r: e.width / 2 } : null;
        leaves = gone.current;
      } else if (!risen) {
        orb = null;
        leaves = false;
      }
      lit = h?.light ? step(lit, 1) : 0;
      const [wantWarm, wantDial] = [h?.cool ? 0 : 1, h?.dial ? 1 : 0];
      warm = step(warm, wantWarm);
      dial = step(dial, wantDial);
      const width = document.documentElement.clientWidth;
      const view = window.innerHeight;
      const seen = placeWorld({ width, height: view, safeArea: inset, scroll: window.scrollY, heroTop, shown: shownNow, risen, leaves, orb });
      const height = box.current?.clientHeight ?? view;
      const { bottom, shift } = holdTo(seen, view, height);
      if (box.current) {
        box.current.style.top = bottom ? "auto" : "0";
        box.current.style.bottom = bottom ? "0" : "auto";
      }
      const place = { ...seen, top: seen.top + shift };
      const moving = shownNow !== show || risen !== (h ? 1 : 0) || (lit > 0 && lit < 1) || warm !== wantWarm || dial !== wantDial;
      const card = h?.light ? h.light.getBoundingClientRect() : null;
      const light = card && card.bottom > 0 && card.width ? { x: card.left + card.width / 2, y: card.top + card.height / 2 + shift, w: card.width / 2, h: card.height / 2, strength: risen * lit * (h?.glow?.() ?? 1) } : null;
      const el = plain.current;
      if (el) {
        const size = place.radius * 2;
        el.style.width = el.style.height = `${size.toFixed(1)}px`;
        el.style.transform = `translate(${(place.x - place.radius).toFixed(1)}px, ${place.top.toFixed(1)}px)`;
        el.style.visibility = place.top < height ? "visible" : "hidden";
      }
      const alive = paint !== null && !calm.matches;
      const key = `${width}x${height}:${place.x.toFixed(1)}:${place.top.toFixed(1)}:${light ? `${light.x.toFixed(0)},${light.y.toFixed(0)}` : ""}`;
      // About 30 pictures a second (every frame while it travels); with motion off, only when something moved.
      const wait = now - painted;
      const due = moving || wait >= 28;
      if (paint && (alive ? due : key !== settled)) {
        // shortcut: it doesn't step back up until the app is reopened.
        if (alive && !moving && painted) slow = wait > 70 ? slow + 1 : Math.max(0, slow - 0.25);
        if (slow > 12) {
          if (tier < SHARP.length - 1) tier++;
          else if (wait > 250) giveUp();
          slow = 0;
        }
        painted = now;
        settled = key;
        const time = alive ? now / 1000 : 20;
        const sharp = SHARP[tier]!;
        paint?.({ width, height, place, light, time, spin: h?.spin?.() ?? 0, orb: orb !== null, warm: 0.32 * warm, dial, sharp });
        sky?.({ width, height, time, sharp, ring: orb && place.rise ? { x: orb.x, y: orb.y, r: orb.r, strength: place.rise } : null });
      }
      if (document.visibilityState === "visible" && (alive || moving)) next();
      else last = 0;
    };
    const next = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    wake.current = next;
    const resized = () => {
      inset = safeArea();
      next();
    };
    const off = hero.subscribe(next);
    window.addEventListener("resize", resized);
    window.visualViewport?.addEventListener("resize", next); // the address bar sliding; the window's own event comes only when it has stopped
    window.addEventListener("scroll", next, { passive: true });
    document.addEventListener("visibilitychange", next);
    calm.addEventListener("change", next);
    next();

    void import("./paint")
      .then(({ createPaint, createSky }) => {
        if (!live || !canvas.current) return;
        paint = createPaint(canvas.current, giveUp);
        if (paint) {
          canvas.current.style.opacity = "1";
          if (plain.current) plain.current.style.opacity = "0";
          sky = heaven.current && createSky(heaven.current);
          if (sky) root.dataset.sky = ""; // the still stars give way to these
        }
        next();
      })
      .catch(() => {}); // offline or an old file: the plain world stays

    return () => {
      live = false;
      delete root.dataset.sky;
      cancelAnimationFrame(frame);
      off();
      window.removeEventListener("resize", resized);
      window.visualViewport?.removeEventListener("resize", next);
      window.removeEventListener("scroll", next);
      document.removeEventListener("visibilitychange", next);
      calm.removeEventListener("change", next);
    };
  }, []);

  return (
    <>
    <canvas ref={heaven} aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-1 h-[100vh] w-full" />
    <div ref={box} aria-hidden="true" data-world className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[100vh] overflow-hidden">
      <div ref={plain} className="world-plain" />
      <canvas ref={canvas} className="absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none" />
    </div>
    </>
  );
}
