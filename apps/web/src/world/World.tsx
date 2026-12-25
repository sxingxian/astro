import { useEffect, useRef } from "react";
import { hero } from "./hero";
import { between, glide, holdTo, placeWorld, type Place } from "./place";
import type { Paint, PaintSky } from "./paint";

/**
 * How finely it's drawn (pixels per CSS pixel) and how often (ms between pictures). A device that can't keep up steps
 * down, and only then gets the plain world.
 */
const PACE = [[1.5, 16.7], [1, 16.7], [1, 33.4], [0.75, 33.4], [0.5, 33.4]] as const;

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
    let begin = () => {};
    const root = document.documentElement;
    let live = true;
    let frame = 0;
    let last = 0;
    let painted = 0;
    let slow = 0;
    let tier = 0;
    let odd = false;
    let warm = hero.get()?.cool ? 0 : 1;
    let dial = 0;
    let lit = 0;
    // Where it stands now, the screen it stands there for, and the place it set off from to get there.
    let here: Place | null = null;
    let at: unknown = null;
    let from: Place | null = null;
    let since = 0;
    let settled = "";
    let drawn: [Place, number] | null = null;
    const safeArea = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-bottom")) || 0;
    let inset = safeArea();

    /** The living world and its sky, or the plain ones. Hidden at once: a canvas that lost its graphics can turn white. */
    let living = false;
    const show = (on: boolean) => {
      living = on;
      for (const c of [canvas.current, heaven.current]) {
        if (!c) continue;
        c.style.visibility = living ? "visible" : "hidden";
        c.style.opacity = living ? "1" : "0";
      }
      if (plain.current) plain.current.style.opacity = living ? "0" : "1";
      if (living && sky) root.dataset.sky = ""; // the still stars give way to these
      else delete root.dataset.sky;
    };
    const stop = () => {
      paint = sky = null;
      show(false);
      next();
    };
    const standPlain = (place: Place, height: number) => {
      const el = plain.current;
      if (!el) return;
      el.style.width = el.style.height = `${(place.radius * 2).toFixed(1)}px`;
      el.style.transform = `translate(${(place.x - place.radius).toFixed(1)}px, ${place.top.toFixed(1)}px)`;
      el.style.visibility = place.top < height ? "visible" : "hidden";
    };
    const draw = (now: number) => {
      frame = 0;
      // A picture that came late (the next screen was being built) doesn't make it leap: it carries on from where it was.
      const dt = last ? Math.min(34, now - last) : 16;
      last = now;
      const h = hero.get();
      const width = document.documentElement.clientWidth;
      const view = window.innerHeight;
      const e = h?.edge.getBoundingClientRect();
      const target = placeWorld({
        width, height: view, safeArea: inset, scroll: window.scrollY,
        heroTop: e ? e.top + window.scrollY : 0,
        shown: gone.current && !h ? 0 : 1, // `away` screens show it only where they ask for it
        risen: h ? 1 : 0,
        leaves: gone.current && h !== null,
        orb: e?.width ? { x: e.left + e.width / 2, y: e.top + e.height / 2, r: e.width / 2 } : null
      });
      // Another screen: it glides there from wherever it stands. People who turned motion off get it there at once.
      const stand = h ? h.edge : gone.current;
      if (stand !== at) [at, from, since, lit] = [stand, here, 0, 0];
      since += dt;
      const way = from && !calm.matches ? glide(since) : 1;
      here = way < 1 ? between(from!, target, way) : target;
      const k = calm.matches ? 1 : 1 - Math.exp(-dt / 190);
      const step = (from: number, to: number) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * k);
      lit = h?.light ? step(lit, 1) : 0;
      const [wantWarm, wantDial] = [h?.cool ? 0 : 1, h?.dial ? 1 : 0];
      warm = step(warm, wantWarm);
      dial = step(dial, wantDial);
      const height = box.current?.clientHeight ?? view;
      const { bottom, shift } = holdTo(here, view, height);
      if (box.current) {
        box.current.style.top = bottom ? "auto" : "0";
        box.current.style.bottom = bottom ? "0" : "auto";
      }
      const place = { ...here, top: here.top + shift };
      drawn = [place, height];
      const moving = way < 1 || (lit > 0 && lit < 1) || warm !== wantWarm || dial !== wantDial;
      const card = h?.light ? h.light.getBoundingClientRect() : null;
      const light = card && card.bottom > 0 && card.width ? { x: card.left + card.width / 2, y: card.top + card.height / 2 + shift, w: card.width / 2, h: card.height / 2, strength: lit * (h?.glow?.() ?? 1) } : null;
      if (!living) standPlain(place, height);
      const alive = paint !== null && !calm.matches;
      const key = `${width}x${height}:${place.x.toFixed(1)}:${place.top.toFixed(1)}:${light ? `${light.x.toFixed(0)},${light.y.toFixed(0)}` : ""}`;
      // With motion off, only when something moved.
      const [most, pace] = PACE[tier]!;
      const sharp = Math.min(most, window.devicePixelRatio || 1);
      const wait = now - painted;
      const due = moving || wait >= pace - 4;
      if (paint && (alive ? due : key !== settled)) {
        // shortcut: it doesn't step back up until the app is reopened.
        if (alive && !moving && painted) slow = wait > pace * 1.45 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 30) {
          slow = 0;
          if (tier < PACE.length - 1) tier++;
          else if (wait > 250) {
            begin = () => {};
            return stop();
          }
        }
        painted = now;
        settled = key;
        const time = alive ? now / 1000 : 20;
        paint({ width, height, place, light, time, spin: h?.spin?.() ?? 0, warm: 0.32 * warm, dial, sharp });
        // Stars alone twinkle too slowly to need every picture.
        odd = !odd;
        if (place.whole || odd || !alive || pace > 20) sky?.({ width, height, time, sharp, ring: place.whole ? { x: here.x, y: here.top + here.radius, r: here.radius, strength: place.whole } : null });
        if (!living) show(true);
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
    // In the background it waits behind the plain night, so coming back never starts with a blank canvas.
    const away = () => {
      if (document.visibilityState === "hidden") {
        show(false);
        if (drawn) standPlain(...drawn);
        painted = 0;
        settled = "";
      }
      next();
    };
    document.addEventListener("visibilitychange", away);
    calm.addEventListener("change", next);
    next();

    // Phones take the graphics away from pages in the background; when they give them back, everything is made again.
    const lost = new Set<EventTarget>();
    const drop = (e: Event) => {
      e.preventDefault(); // without this they never come back
      lost.add(e.currentTarget!);
      stop();
    };
    const back = (e: Event) => {
      lost.delete(e.currentTarget!);
      if (!lost.size) begin();
    };
    const canvases = [canvas.current, heaven.current].filter((c) => c !== null);
    for (const c of canvases) {
      c.addEventListener("webglcontextlost", drop);
      c.addEventListener("webglcontextrestored", back);
    }
    void import("./paint")
      .then(({ createPaint, createSky }) => {
        begin = () => {
          if (!live || !canvas.current) return;
          paint = createPaint(canvas.current);
          if (!paint) return;
          sky = heaven.current && createSky(heaven.current);
          settled = "";
          next(); // shows once its first picture is drawn
        };
        begin();
      })
      .catch(() => {}); // offline or an old file: the plain world stays

    return () => {
      live = false;
      delete root.dataset.sky;
      cancelAnimationFrame(frame);
      for (const c of canvases) {
        c.removeEventListener("webglcontextlost", drop);
        c.removeEventListener("webglcontextrestored", back);
      }
      off();
      window.removeEventListener("resize", resized);
      window.visualViewport?.removeEventListener("resize", next);
      window.removeEventListener("scroll", next);
      document.removeEventListener("visibilitychange", away);
      calm.removeEventListener("change", next);
    };
  }, []);

  return (
    <>
    <canvas ref={heaven} aria-hidden="true" className="pointer-events-none invisible fixed inset-x-0 top-0 -z-1 h-[100vh] w-full" />
    <div ref={box} aria-hidden="true" data-world className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[100vh] overflow-hidden">
      <div ref={plain} className="world-plain" />
      <canvas ref={canvas} className="invisible absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none" />
    </div>
    </>
  );
}
