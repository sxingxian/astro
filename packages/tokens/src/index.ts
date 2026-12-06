export { contrastRatio } from "./contrast";

export const colors = {
  night: "#06080F",
  ink: "#0E1424",
  nebula: "#16203A",
  accent: "#8CB2FF",
  gold: "#E9B44C",
  moon: "#E6ECF5",
  haze: "#A9B4C8",
  muted: "#7E8BA3",
  error: "#E26D6D",
  paper: "#F4EEE2",
  inkDay: "#1B1830",
  goldDeep: "#7A5710"
} as const;

export const ease = {
  out: "cubic-bezier(0.23,1,0.32,1)",
  inOut: "cubic-bezier(0.77,0,0.175,1)",
  /** The card turning over (liquid glass reading). */
  expo: "cubic-bezier(0.87,0,0.13,1)",
  /** Glass swelling when pressed. */
  spring: "cubic-bezier(0.34,1.56,0.64,1)"
} as const;

/** Durations in milliseconds. UI transitions stay at or under 300 ms. */
export const duration = { press: 140, hover: 200, ui: 240 } as const;
