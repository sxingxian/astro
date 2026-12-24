import { describe, expect, it } from "vitest";
import { angleStep, baseAngle, cardAngle, coastStep, DESKTOP_FAN, dragDegrees, edgeVelocity, horizonFan, indexAt, keepVisible, maxRotation, PHONE_FAN } from "@/lib/draw/fan-geometry";

/** The fan as Picker.tsx sizes it on a phone this wide (the world is never under 300 px round). */
const phone = (w: number) => horizonFan(Math.max(300, w * 0.846), w < 360 ? 72 : 92);

describe("fan geometry", () => {
  it("spaces the cards as approved: 3° for 78, 3.3° for 56, 5.5° for 22", () => {
    expect(angleStep(78)).toBe(3);
    expect(angleStep(56)).toBe(3.3);
    expect(angleStep(22)).toBe(5.5);
  });

  it("slides only within the 115 px edge zone, steady on entering and faster at the edge", () => {
    expect(edgeVelocity(200, 390)).toBe(0);
    expect(edgeVelocity(116, 390)).toBe(0);
    const enterLeft = edgeVelocity(114, 390);
    expect(enterLeft).toBeGreaterThanOrEqual(1.35);
    expect(edgeVelocity(1, 390)).toBeGreaterThan(enterLeft);
    expect(edgeVelocity(1, 390)).toBeLessThanOrEqual(3);
    // Near the left edge the fan turns right to bring the left-hand cards in, and the other way on the right.
    expect(edgeVelocity(276, 390)).toBeLessThanOrEqual(-1.35);
    expect(edgeVelocity(389, 390)).toBeLessThan(edgeVelocity(276, 390));
  });

  it("finds the card under the finger, and nothing away from the fan", () => {
    // Straight up from the pivot, among the cards, with no rotation: the middle of a 22-card fan.
    const y = -(PHONE_FAN.radius - 40);
    expect(indexAt(0, y, 0, 22)).toBe(11);
    expect(indexAt(0, -50, 0, 22)).toBe(-1); // inside the world
    expect(indexAt(0, y - 140, 0, 22)).toBe(-1);
    expect(indexAt(-1000, -10, 0, 22)).toBe(-1);
  });

  it("turns the fan so a chosen card is in view, never past the ends", () => {
    const max = maxRotation(78, 390);
    expect(max).toBeGreaterThan(0);
    const r = keepVisible(0, 0, 78, 390);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThanOrEqual(max);
    expect(keepVisible(77, 0, 78, 390)).toBeGreaterThanOrEqual(-max);
    expect(keepVisible(39, 0, 78, 390)).toBe(0);
  });

  it("stands the cards on the world's edge, their feet just behind it, closer together on a computer's larger world", () => {
    for (const [g, world] of [[PHONE_FAN, 330], [DESKTOP_FAN, 700]] as const) {
      expect(g.radius).toBeGreaterThan(world);
      expect(g.radius - g.cardH).toBeLessThan(world);
      expect(g.cardH / g.cardW).toBeCloseTo(216 / 128);
      expect(g.lift).toBeLessThan(g.cardTop); // room for a lifted card
    }
    expect(angleStep(78, DESKTOP_FAN)).toBeCloseTo(1.9);
  });

  it("keeps the 78-card fan wider than the screen at every width, so the edges always slide", () => {
    for (const w of [320, 390, 640]) expect(maxRotation(78, w, phone(w)), `${w} px`).toBeGreaterThan(0);
    for (const w of [1024, 1280, 1600]) expect(maxRotation(78, w, horizonFan(w * 0.547, 124, 0.633)), `${w} px`).toBeGreaterThan(0);
  });

  it("turns the fan so a chosen card, lifted, stays fully on a small phone screen", () => {
    for (const w of [320, 390]) {
      const g = phone(w);
      for (const i of [0, 10, 19, 40, 77]) {
        const rot = keepVisible(i, 0, 78, w, g);
        const a = (baseAngle(i, 78, rot) * Math.PI) / 180;
        const centre = w / 2 + (g.radius + g.lift) * Math.sin(a);
        expect(centre - g.cardW / 2, `${w} px, card ${i}`).toBeGreaterThanOrEqual(0);
        expect(centre + g.cardW / 2, `${w} px, card ${i}`).toBeLessThanOrEqual(w);
      }
    }
  });

  it("finds the card that is drawn under the finger while a lifted card has nudged its neighbours apart", () => {
    const r = PHONE_FAN.radius - 40;
    const at = (deg: number) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)] as const;
    // 78 cards, card 40 (index 39) lifted: index 41 is drawn at 9.9°, index 40 at 5.7°.
    expect(cardAngle(41, 78, 0, 39)).toBeCloseTo(9.9);
    expect(indexAt(...at(9.6), 0, 78, PHONE_FAN, 39)).toBe(41);
    expect(indexAt(...at(6), 0, 78, PHONE_FAN, 39)).toBe(40);
    // With nothing lifted the resting positions are used, as before.
    expect(indexAt(...at(9.6), 0, 78, PHONE_FAN)).toBe(42);
  });

  it("turns the fan with the finger: dragging left turns it left by the distance moved along the cards", () => {
    expect(dragDegrees(-100, PHONE_FAN)).toBeCloseTo((-100 / (PHONE_FAN.radius - PHONE_FAN.cardH / 2)) * (180 / Math.PI));
    expect(dragDegrees(100, PHONE_FAN)).toBeGreaterThan(0);
    // The larger desktop fan turns less for the same distance.
    expect(Math.abs(dragDegrees(100, DESKTOP_FAN))).toBeLessThan(dragDegrees(100, PHONE_FAN));
  });

  it("lets a flicked fan coast to a stop at the same pace on any screen refresh rate", () => {
    expect(coastStep(2, 1)).toBeCloseTo(2 * 0.94);
    expect(coastStep(-2, 1)).toBeCloseTo(-2 * 0.94);
    // Two half-length frames (120 Hz) slow it as much as one full frame (60 Hz).
    expect(coastStep(coastStep(2, 0.5), 0.5)).toBeCloseTo(coastStep(2, 1));
    expect(coastStep(0.01, 1)).toBe(0);
  });
});
