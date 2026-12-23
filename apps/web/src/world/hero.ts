/** Today's opening tells the world where to stand: `edge` marks its top, and light pours from behind `light` (the card). */
export interface Hero {
  edge: HTMLElement;
  light: HTMLElement | null;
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
