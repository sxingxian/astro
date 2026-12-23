/**
 * Where the glass world stands. Its top edge is `top` px down the window and it is wide enough to leave the sides `sag`
 * px lower than the middle; everything is worked out from that, so the drawn and the plain version always match.
 */
export interface Place {
  top: number;
  radius: number;
  /** 0 low on the horizon, 1 risen (Today's opening). */
  rise: number;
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
 * `shown` 0–1 slides the world in from below; `risen` 0–1 is how far it has moved to Today's opening, where it stands at
 * `heroTop` (from the top of the page) and sinks to its low place as the page scrolls.
 */
export function placeWorld(v: { width: number; height: number; safeArea: number; scroll: number; heroTop: number; shown: number; risen: number }): Place {
  const low = v.height - lowHeight(v.width, v.safeArea);
  const rise = v.risen * (1 - smooth(clamp01(v.scroll / (v.height * 0.42))));
  const top = mix(low, v.heroTop, rise);
  const flat = radiusFor(v.width, v.width < WIDE ? 64 : 46);
  // Radii are mixed by curvature, so the edge bends evenly instead of snapping round at the end.
  const radius = 1 / mix(1 / flat, 1 / risenRadius(v.width), rise);
  return { top: mix(v.height + 60, top, smooth(v.shown)), radius, rise };
}
