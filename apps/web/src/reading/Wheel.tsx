import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { hero } from "../world/hero";
import { clamp01, risenRadius, WIDE } from "../world/place";

export interface WheelItem {
  key: string;
  label: string;
  /** One card, or a theme and its clarifier, each laid out at 128 × 216. */
  cards: ReactNode[];
  /** What it says, line by line: each slides in a little later than the one above. */
  lines: ReactNode[];
}

const DEG = Math.PI / 180;
const APART = 23.5;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const soft = (k: number) => k * k * (3 - 2 * k);

/**
 * Past, Present and Future on one wheel around the world (owner, 24 Dec: "when navigating in three pairs, animate it").
 * Moving between them turns the wheel and the world together: the pair you leave sets while the next rises. By tab,
 * swipe, a tap on a side pair or arrow keys; without movement for people who turned motion off. The first is on the left,
 * the last on the right, and it doesn't wrap round. Seasonal and larger spreads use it too, one card at each place.
 */
export function Wheel({ label, items, start }: { label: string; items: WheelItem[]; start: number }) {
  const box = useRef<HTMLElement>(null);
  const edge = useRef<HTMLSpanElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const pairs = useRef<(HTMLDivElement | null)[]>([]);
  const panels = useRef<(HTMLElement | null)[]>([]);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [at, setAt] = useState(start);
  const m = useRef({ to: start, pos: start, vel: 0, frame: 0, last: 0, open: 0, drag: null as null | { x: number; pos: number; moved: boolean; lx: number; lt: number; v: number } });
  const wake = useRef(() => {});

  const go = (i: number) => {
    const next = Math.max(0, Math.min(items.length - 1, i));
    m.current.to = next;
    setAt(next);
    wake.current();
    // Long names (seasonal spreads) don't all fit on a phone: the row moves so the chosen one is in view.
    const tab = tabs.current[next];
    const row = tab?.parentElement?.parentElement;
    if (tab && row) row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  useLayoutEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const s = m.current;
    const place = () => {
      const el = box.current;
      if (!el || !edge.current || !light.current || !line.current) return;
      const width = el.clientWidth;
      const wide = width >= WIDE;
      const world = risenRadius(width);
      const cardW = wide ? 176 : Math.min(114, width * 0.292);
      const cardH = cardW * 1.6875;
      const top = edge.current.offsetTop; // the world's edge
      const centre = top + world;
      const two = (items[0]?.cards.length ?? 1) > 1;
      const up = 1 - (1 - s.open) ** 3; // opening: the pairs rise from behind the world
      items.forEach((_, i) => {
        const off = i - s.pos;
        const far = Math.abs(off);
        const k = soft(clamp01(far));
        const angle = off * APART * (far > 1 ? 1 + (far - 1) * 0.35 : 1);
        const r = world + mix(cardH / 2 + (wide ? 22 : 38), cardH * 0.3, k) - (1 - up) * (190 + far * 60);
        const p = pairs.current[i];
        if (p) {
          p.style.transform = `translate(${(width / 2 + Math.sin(angle * DEG) * r).toFixed(1)}px, ${(centre - Math.cos(angle * DEG) * r).toFixed(1)}px) rotate(${(angle * 0.62).toFixed(2)}deg) scale(${mix(1, 0.385, k).toFixed(3)})`;
          p.style.opacity = String(clamp01(2.1 - far));
          p.style.filter = k > 0.01 ? `brightness(${mix(1, 0.74, k).toFixed(2)})` : "";
          p.style.zIndex = far < 0.5 ? "3" : "1";
          // The two cards close up at the side and open out, turning to face you, as they reach the middle.
          const gap = two ? mix(cardW * 0.553, cardW * 0.23, k) : 0;
          const yaw = Math.max(-1, Math.min(1, off * 1.6)) * Math.sin(clamp01(far) * Math.PI) * 38;
          [...p.children].forEach((c, j) => {
            const side = two ? (j ? 1 : -1) : 0;
            (c as HTMLElement).style.transform = `translate(-50%, -50%) translateX(${(side * gap).toFixed(1)}px) perspective(700px) rotateY(${(-yaw + side * s.vel * 1.6).toFixed(1)}deg) scale(${(cardW / 128).toFixed(4)})`;
          });
        }
        const t = panels.current[i];
        if (t) {
          const seen = clamp01(1 - far * 2.1);
          t.hidden = seen < 0.01;
          t.style.opacity = (seen * up).toFixed(3);
          [...t.children].forEach((c, j) => ((c as HTMLElement).style.transform = far > 0.002 ? `translateX(${(off * (56 + Math.min(j, 4) * 34)).toFixed(1)}px)` : ""));
        }
      });
      // The underline travels between the words, stretching a little on the way.
      const f = Math.max(0, Math.min(items.length - 1, s.pos));
      const [a, b] = [tabs.current[Math.floor(f)], tabs.current[Math.min(items.length - 1, Math.floor(f) + 1)]];
      if (a && b) {
        const k = f - Math.floor(f);
        const stretch = Math.sin(k * Math.PI) * 10;
        line.current.style.width = `${(mix(a.offsetWidth, b.offsetWidth, k) - 24 + stretch).toFixed(1)}px`;
        line.current.style.transform = `translateX(${(mix(a.offsetLeft, b.offsetLeft, k) + 12 - stretch / 2).toFixed(1)}px)`;
      }
      // The light gathers behind the pair once it's still.
      const still = clamp01(1 - Math.abs(s.pos - Math.round(s.pos)) * 2.6) * up;
      light.current.style.width = `${Math.max(8, (two ? cardW * 1.72 : cardW * 0.94) * still).toFixed(0)}px`;
      light.current.style.height = `${(cardH * 0.86).toFixed(0)}px`;
      light.current.style.top = `${(top - cardH / 2 - (wide ? 22 : 38) + (1 - up) * 190).toFixed(0)}px`;
    };
    const tick = (now: number) => {
      s.frame = 0;
      const dt = Math.min(0.05, s.last ? (now - s.last) / 1000 : 0.016);
      s.last = now;
      s.open = calm.matches ? 1 : Math.min(1, s.open + dt / 0.9);
      if (!s.drag) {
        if (calm.matches) {
          s.pos = s.to;
          s.vel = 0;
        }
        // A spring with a touch of overshoot, so a pair settles into place instead of stopping dead.
        for (let i = 0; i < 4; i++) {
          s.vel += ((s.to - s.pos) * 62 - s.vel * 12.5) * (dt / 4);
          s.pos += s.vel * (dt / 4);
        }
        if (Math.abs(s.to - s.pos) < 0.0008 && Math.abs(s.vel) < 0.004) {
          s.pos = s.to;
          s.vel = 0;
        }
      }
      place();
      if (s.drag || s.pos !== s.to || s.open < 1) wake.current();
      else s.last = 0;
    };
    wake.current = () => {
      if (!s.frame) s.frame = requestAnimationFrame(tick);
    };
    if (calm.matches) s.open = 1;
    place();
    wake.current();
    const size = new ResizeObserver(place);
    if (box.current) size.observe(box.current);
    void document.fonts?.ready.then(place); // the underline follows the words' real width
    return () => {
      size.disconnect();
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    };
  }, [items.length]);

  useEffect(() => {
    if (edge.current) hero.set({ edge: edge.current, light: light.current, spin: () => m.current.pos * APART * DEG, glow: () => 0.7 });
    return () => hero.set(null);
  }, []);

  const release = (e: React.PointerEvent, cancelled: boolean) => {
    const s = m.current;
    const d = s.drag;
    s.drag = null;
    if (!d) return;
    if (d.moved) {
      const flick = e.timeStamp - d.lt < 90 && Math.abs(d.v) > 0.35 ? -Math.sign(d.v) : 0;
      return go(flick ? Math.round(d.pos) + flick : Math.round(s.pos));
    }
    if (cancelled || !box.current) return;
    const x = (e.clientX - box.current.getBoundingClientRect().left) / box.current.clientWidth;
    const side = box.current.clientWidth >= WIDE ? 0.36 : 0.24;
    if (x < side) go(s.to - 1);
    else if (x > 1 - side) go(s.to + 1);
  };

  return (
    <section ref={box} className="wheel">
      <div className="wheel-row">
      <div role="tablist" aria-label={label} className="wheel-tabs">
        {items.map((it, i) => (
          <button
            key={it.key}
            ref={(el) => void (tabs.current[i] = el)}
            type="button"
            role="tab"
            id={`tab-${it.key}`}
            aria-selected={i === at}
            aria-controls={`pair-${it.key}`}
            tabIndex={i === at ? 0 : -1}
            onClick={() => go(i)}
            onKeyDown={(e) => {
              const by = { ArrowRight: 1, ArrowLeft: -1, Home: -items.length, End: items.length }[e.key];
              if (!by) return;
              e.preventDefault();
              go(at + by);
              tabs.current[Math.max(0, Math.min(items.length - 1, at + by))]?.focus({ preventScroll: true });
            }}
          >
            {it.label}
          </button>
        ))}
        <span ref={line} aria-hidden="true" className="wheel-line" />
      </div>
      </div>
      <span ref={edge} aria-hidden="true" className="hero-edge wheel-edge" />
      <span ref={light} aria-hidden="true" className="wheel-light" />
      {/* Their names are in the words below; the tabs do the same for the keyboard and screen readers. */}
      <div
        aria-hidden="true"
        data-testid="wheel"
        data-at={items[at]?.key}
        className="wheel-stage"
        onPointerDown={(e) => {
          if (e.button) return;
          m.current.drag = { x: e.clientX, pos: m.current.pos, moved: false, lx: e.clientX, lt: e.timeStamp, v: 0 };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = m.current;
          const d = s.drag;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 8) d.moved = true;
          if (!d.moved) return;
          const end = items.length - 1;
          const next = d.pos - dx / ((box.current?.clientWidth ?? 390) >= WIDE ? 300 : 170);
          s.pos = next < 0 ? next * 0.35 : next > end ? end + (next - end) * 0.35 : next; // it resists past the ends
          s.vel = 0;
          const dt = e.timeStamp - d.lt;
          if (dt > 0) {
            d.v = 0.7 * ((e.clientX - d.lx) / dt) + 0.3 * d.v;
            d.lx = e.clientX;
            d.lt = e.timeStamp;
          }
          wake.current();
        }}
        onPointerUp={(e) => release(e, false)}
        onPointerCancel={(e) => release(e, true)}
      >
        {items.map((it, i) => (
          <div key={it.key} ref={(el) => void (pairs.current[i] = el)} className="wheel-pair">
            {it.cards.map((c, j) => <span key={j}>{c}</span>)}
          </div>
        ))}
      </div>
      <div className="wheel-words">
        {items.map((it, i) => (
          <article key={it.key} ref={(el) => void (panels.current[i] = el)} id={`pair-${it.key}`} role="tabpanel" aria-labelledby={`tab-${it.key}`} hidden={i !== start}>
            {it.lines.map((l, j) => <div key={j}>{l}</div>)}
          </article>
        ))}
      </div>
    </section>
  );
}
