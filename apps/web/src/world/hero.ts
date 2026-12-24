/**
 * `cool`: ice, violet and pink without the gold (readings). `dial`: a ring of ticks turns around it. `glow`: how strong
 * the light is, 1 being Today's.
 * A screen tells the world where to stand: `edge` marks the top of its horizon (a point), or, when it has a size, the
 * circle the whole world fills. Light pours from behind `light` (the card). `spin` rolls the world, in radians.
 */
export interface Hero {
  edge: HTMLElement;
  light: HTMLElement | null;
  spin?: () => number;
  cool?: boolean;
  dial?: boolean;
  glow?: () => number;
}
let now: Hero | null = null;
const listeners = new Set<() => void>();
export const hero = {
  get: () => now,
  set: (next: Hero | null) => {
    now = next;
    listeners.forEach((l) => l());
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  }
};
