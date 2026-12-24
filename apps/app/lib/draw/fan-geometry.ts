/**
 * The fan picker's geometry, from the approved "Fan out" prototype, standing on the horizon since 24 Dec. The fan turns around a pivot below the cards;
 * angles are in degrees, positions in px relative to the pivot (y negative = up).
 */

const STEPS: Record<number, number> = { 78: 3, 56: 3.3, 22: 5.5 };

/**
 * The fan's size. It stands on the edge of the glass world (Horizon, 24 Dec), so its pivot is the world's centre.
 * `radius` is the pivot's distance to the card tops; points nearer the pivot than `inner`, or further than `outer`, are
 * off the fan. `spacing` tightens the steps between cards on a large world.
 */
export interface FanGeometry {
  cardW: number;
  cardH: number;
  radius: number;
  cardTop: number;
  inner: number;
  outer: number;
  lift: number;
  spacing: number;
}
/** How much of a card stands above the world's edge; its feet are behind it. */
export const STANDS = 0.9;
/** The fan on a world `world` px round, with cards `cardW` wide. */
export function horizonFan(world: number, cardW: number, spacing = 1): FanGeometry {
  const cardH = cardW * 1.6875; // the card's own shape, 128 × 216
  const lift = Math.round(cardH * 0.26);
  const radius = world + cardH * STANDS;
  // The space above the cards is just enough for a lifted one.
  const cardTop = lift + 14;
  return { cardW, cardH, radius, cardTop, inner: radius - cardH, outer: radius + lift + 14, lift, spacing };
}
/** The approved sizes: a 390 px phone and a 1280 px computer. */
export const PHONE_FAN = horizonFan(330, 92);
export const DESKTOP_FAN = horizonFan(700, 124, 0.633);

/** Degrees between neighbouring cards: 78 → 3, 56 → 3.3, 22 → 5.5; other sizes in between. */
export function angleStep(size: number, g: FanGeometry = PHONE_FAN): number {
  return g.spacing * (STEPS[size] ?? Math.min(6, Math.max(2.5, 3 + ((78 - size) / (78 - 22)) * 2.5)));
}

export const spreadOf = (size: number, g: FanGeometry = PHONE_FAN) => angleStep(size, g) * (size - 1);

/** How far either side of centre a card can sit, lifted, and still be fully on a stage this wide. */
export function safeAngle(width: number, g: FanGeometry = PHONE_FAN): number {
  // Room for the whole card, raised by its lift, so a chosen card is never pushed off the side of the stage.
  const s = Math.max(0, Math.min(1, (width / 2 - g.cardW * 0.75) / (g.radius + g.lift)));
  return Math.max(4, Math.min(72, (Math.asin(s) * 180) / Math.PI));
}

/** The furthest the fan can turn either way: enough to bring the end cards into view, no further. */
export function maxRotation(size: number, width: number, g: FanGeometry = PHONE_FAN): number {
  const m = spreadOf(size, g) / 2 - safeAngle(width, g);
  // Less than one card out of view still reads as a fan that fits: no sliding and no edge arrows.
  return m < angleStep(size, g) ? 0 : m;
}

export const clampRotation = (rot: number, size: number, width: number, g: FanGeometry = PHONE_FAN) => {
  const m = maxRotation(size, width, g);
  return Math.max(-m, Math.min(m, rot));
};

/** A card's resting angle with the fan turned by `rot`. */
export const baseAngle = (i: number, size: number, rot: number, g: FanGeometry = PHONE_FAN) => -spreadOf(size, g) / 2 + i * angleStep(size, g) + rot;

/** A card's angle with the neighbours of the lifted card nudged apart. */
export function cardAngle(i: number, size: number, rot: number, focus: number, g: FanGeometry = PHONE_FAN): number {
  const base = baseAngle(i, size, rot, g);
  if (focus < 0) return base;
  const d = i - focus;
  const gap = Math.max(1.2, Math.max(0, 5 - angleStep(size, g)) * 0.6);
  return base + Math.sign(d) * Math.min(Math.abs(d), 3) * gap;
}

/** How high a card lifts: the one under the finger most, its neighbours a little. */
export const cardLift = (i: number, focus: number, g: FanGeometry = PHONE_FAN): number => (focus >= 0 ? Math.max(0, 1 - Math.abs(i - focus) / 2.5) * g.lift : 0);

/**
 * The card drawn under a point (relative to the pivot), or -1 when the point is off the fan. With a card lifted
 * (`focus`), its neighbours sit nudged apart, so the nearest drawn card is chosen rather than the resting slot.
 */
export function indexAt(px: number, py: number, rot: number, size: number, g: FanGeometry = PHONE_FAN, focus = -1): number {
  const dist = Math.hypot(px, py);
  if (dist < g.inner || dist > g.outer) return -1;
  const angle = (Math.atan2(px, -py) * 180) / Math.PI - rot;
  const step = angleStep(size, g);
  const guess = Math.round((angle + spreadOf(size, g) / 2) / step);
  if (focus < 0) return guess < 0 || guess > size - 1 ? -1 : guess;
  let best = -1;
  let bestDiff = Infinity;
  for (let i = Math.max(0, guess - 4); i <= Math.min(size - 1, guess + 4); i++) {
    const diff = Math.abs(cardAngle(i, size, 0, focus, g) - angle);
    if (diff < bestDiff) [best, bestDiff] = [i, diff];
  }
  // Past either end of the deck by more than a card: off the fan.
  return bestDiff > step ? -1 : best;
}

/** Degrees the fan turns when a finger drags `dx` px sideways: the cards' middles move with the finger. */
export const dragDegrees = (dx: number, g: FanGeometry = PHONE_FAN) => (dx / (g.radius - g.cardH / 2)) * (180 / Math.PI);

const COAST_FRICTION = 0.94;
/**
 * A flicked fan's speed (degrees per 60 Hz frame) after `frames` more frames, where `frames` is the elapsed time in
 * 60 Hz frames (1 at 60 Hz, 0.5 at 120 Hz). Stops below 0.02°/frame.
 */
export function coastStep(v: number, frames: number): number {
  const next = v * COAST_FRICTION ** frames;
  return Math.abs(next) < 0.02 ? 0 : next;
}

/**
 * How fast the fan turns (degrees per frame) with the pointer at `x`. Zero outside the edge zone; on entering it,
 * a steady 45% of `speed`, rising to `speed` at the edge. Positive near the left edge (turns the fan right to bring
 * the left-hand cards in), negative near the right.
 */
export function edgeVelocity(x: number, width: number, zone = 115, speed = 3): number {
  let near = 0;
  if (x < zone) near = 1 - Math.max(0, x) / zone;
  else if (x > width - zone) near = -(1 - Math.max(0, width - x) / zone);
  if (near === 0) return 0;
  const mag = speed * 0.45 + speed * 0.55 * Math.abs(near);
  return near > 0 ? mag : -mag;
}

/** The rotation that keeps card `i` in view, changed as little as possible. */
export function keepVisible(i: number, rot: number, size: number, width: number, g: FanGeometry = PHONE_FAN): number {
  const safe = safeAngle(width, g);
  const a = baseAngle(i, size, rot, g);
  let next = rot;
  if (a > safe) next -= a - safe;
  if (a < -safe) next += -safe - a;
  return clampRotation(next, size, width, g);
}
