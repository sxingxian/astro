/**
 * Where the glass world stands. Its top edge is `top` px down the window and it is wide enough to leave the sides `sag`
 * px lower than the middle; everything is worked out from that, so the drawn and the plain version always match.
 */
export interface Place {
  /** Its centre, across. */
  x: number;
  top: number;
  radius: number;
  /** 0 low on the horizon, 1 risen (Today's opening). */
  rise: number;
  /** 0–1: how much it's the whole world in a circle (readings, Numbers) rather than a horizon. */
  whole: number;
}

/** The wide breakpoint the app's frame uses (menu at the top, no bottom menu). */
export const WIDE = 1024;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);
export const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** How much of the world shows when it's low: enough to hold the phone menu, a slim edge on a computer. */
export const lowHeight = (width: number, safeArea = 0) => (width < WIDE ? 128 + safeArea : 74);
const radiusFor = (width: number, sag: number) => ((width / 2) ** 2 + sag ** 2) / (2 * sag);

/** Today's world: 330 px round on a 390 px phone, 700 px on a 1280 px screen, in between on a tablet. */
export function risenRadius(width: number): number {
  const share = mix(0.846, 0.547, clamp01((width - 600) / (WIDE - 600)));
  return Math.max(300, width * share);
}

/**
 * `orb`, a circle on screen, is where a reading wants the whole world; it moves with the page. `leaves`: scrolling takes
 * the world away with the page instead of down to the menu (screens without one).
 * `shown` 0–1 slides the world in from below; `risen` 0–1 is how far it has moved to Today's opening, where it stands at
 * `heroTop` (from the top of the page) and sinks to its low place as the page scrolls.
 */
export function placeWorld(v: { width: number; height: number; safeArea: number; scroll: number; heroTop: number; shown: number; risen: number; leaves?: boolean; orb?: { x: number; y: number; r: number } | null }): Place {
  const low = v.leaves ? v.height + 60 : v.height - lowHeight(v.width, v.safeArea);
  const rise = v.orb || v.leaves ? v.risen : v.risen * (1 - smooth(clamp01(v.scroll / (v.height * 0.42))));
  const top = mix(low, v.orb ? v.orb.y - v.orb.r : v.leaves ? v.heroTop - v.scroll : v.heroTop, rise);
  const flat = radiusFor(v.width, v.width < WIDE ? 64 : 46);
  // Radii are mixed by curvature, so the edge bends evenly instead of snapping round at the end.
  const radius = 1 / mix(1 / flat, 1 / (v.orb?.r ?? risenRadius(v.width)), rise);
  return { x: v.orb ? mix(v.width / 2, v.orb.x, rise) : v.width / 2, top: mix(v.height + 60, top, smooth(v.shown)), radius, rise, whole: v.orb ? rise : 0 };
}

/** Part of the way from one place to another. Bent by curvature, like the radii above. */
export const between = (a: Place, b: Place, k: number): Place => ({
  x: mix(a.x, b.x, k),
  top: mix(a.top, b.top, k),
  radius: 1 / mix(1 / a.radius, 1 / b.radius, k),
  rise: mix(a.rise, b.rise, k),
  whole: mix(a.whole, b.whole, k)
});

/** How far along a glide is, `ms` after it set off: it starts gently, never overshoots, and is there after about a second. */
export const glide = (ms: number): number => (ms > 1100 ? 1 : 1 - (1 + ms / 110) * Math.exp(-ms / 110));

/**
 * Browsers whose address bar slides away while scrolling: the visible window (`view`) grows long before the page is laid
 * out again. So the world's box is always as tall as the window gets (100vh, `box`), and never cut short. Low down it
 * hangs from the bottom, where the browser itself keeps it on the edge, like the menu; risen, it hangs from the top, with
 * the card. `shift` is how much further down things are in the box than in the window.
 */
export const holdTo = (place: Place, view: number, box: number): { bottom: boolean; shift: number } =>
  place.rise === 0 ? { bottom: true, shift: box - view } : { bottom: false, shift: 0 };
