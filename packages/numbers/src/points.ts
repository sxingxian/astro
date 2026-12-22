import { DEFAULT_DATE_WEIGHTS, DEFAULT_PERSONAL_WEIGHTS, type DateWeights, type PersonalWeights } from "./scores.ts";

/**
 * The points per layer the owner edits in the portal (Part B3): every layer and the Cantonese sounds for 8, 9, 6 and 4,
 * each a whole number from −5 to 5. The tie-break nudge (jitter) isn't editable. Stored as JSON; read back through
 * the same check, so a bad row can't reach the engine.
 */

export const POINT_MIN = -5;
export const POINT_MAX = 5;
export const SOUND_DIGITS = ["8", "9", "6", "4"] as const;
export const PERSONAL_LAYERS = ["lifePath", "personalDay", "expression", "personalYear", "personalMonth", "birthDay", "kuaOwn", "kuaFeeder", "kuaDrain", "dayFeedsKua", "dayClashesKua", "loShuMissing", "taste", "patternTriangle12", "patternMirror", "patternComplement", "patternTriangleHeart", "patternLearn"] as const;
export const DATE_LAYERS = ["universalDay", "weekdayPlanet", "universalMonth", "universalYear", "dayOfMonth", "stemElement", "branchElement", "feedsStem"] as const;

type Sounds = Record<(typeof SOUND_DIGITS)[number], number>;
export type PersonalPoints = Record<(typeof PERSONAL_LAYERS)[number], number> & { sounds: Sounds };
export type DatePoints = Record<(typeof DATE_LAYERS)[number], number> & { sounds: Sounds };

const point = (v: unknown, name: string): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < POINT_MIN || v > POINT_MAX) throw new RangeError(`${name} must be a whole number from ${POINT_MIN} to ${POINT_MAX}`);
  return v;
};

function read<K extends string>(raw: unknown, layers: readonly K[]): Record<K, number> & { sounds: Sounds } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new RangeError("points must be an object");
  const o = raw as Record<string, unknown>;
  const s = o.sounds as Record<string, unknown> | undefined;
  if (!s || typeof s !== "object" || Array.isArray(s)) throw new RangeError("sounds must be an object");
  const extra = [...Object.keys(o).filter((k) => k !== "sounds" && !(layers as readonly string[]).includes(k)), ...Object.keys(s).filter((k) => !(SOUND_DIGITS as readonly string[]).includes(k))];
  if (extra.length) throw new RangeError(`unknown points: ${extra.join(", ")}`);
  const out = Object.fromEntries(layers.map((k) => [k, point(o[k], k)])) as Record<K, number>;
  return { ...out, sounds: Object.fromEntries(SOUND_DIGITS.map((d) => [d, point(s[d], `sound ${d}`)])) as Sounds };
}

/** Layers added after the first published versions: older versions keep their defaults; none can be below 0. */
const LATER_LAYERS = ["taste", "patternTriangle12", "patternMirror", "patternComplement", "patternTriangleHeart", "patternLearn"] as const;
/** Points saved before 22 Dec under the methods' old names (the "heart" then was the 12-digit triangle). */
const RENAMED: Readonly<Record<string, string>> = { patternHeart: "patternTriangle12", patternOpposite: "patternComplement" };

/** Throws a RangeError naming the first bad or unknown point. */
export function readPersonalPoints(raw: unknown): PersonalPoints {
  const named = raw && typeof raw === "object" && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [RENAMED[k] ?? k, v])) : raw;
  const o = named && typeof named === "object" ? { ...Object.fromEntries(LATER_LAYERS.map((k) => [k, DEFAULT_PERSONAL_WEIGHTS[k]])), ...named } : named;
  const p = read(o, PERSONAL_LAYERS);
  for (const k of LATER_LAYERS) if (p[k] < 0) throw new RangeError(`${k} must be a whole number from 0 to 5`);
  return p;
}
export const readDatePoints = (raw: unknown): DatePoints => read(raw, DATE_LAYERS);

const soundsOf = (s: PersonalWeights["sounds"]): Sounds => Object.fromEntries(SOUND_DIGITS.map((d) => [d, s[Number(d)] ?? 0])) as Sounds;

/** The built-in defaults as points (version 0). */
export const DEFAULT_PERSONAL_POINTS: PersonalPoints = { ...(Object.fromEntries(PERSONAL_LAYERS.map((k) => [k, DEFAULT_PERSONAL_WEIGHTS[k]])) as Record<(typeof PERSONAL_LAYERS)[number], number>), sounds: soundsOf(DEFAULT_PERSONAL_WEIGHTS.sounds) };
export const DEFAULT_DATE_POINTS: DatePoints = { ...(Object.fromEntries(DATE_LAYERS.map((k) => [k, DEFAULT_DATE_WEIGHTS[k]])) as Record<(typeof DATE_LAYERS)[number], number>), sounds: soundsOf(DEFAULT_DATE_WEIGHTS.sounds) };

/** Points → the engine's weights (the nudge stays at its default). */
export const personalWeights = (p: PersonalPoints): PersonalWeights => ({ ...p, sounds: { ...p.sounds }, jitter: DEFAULT_PERSONAL_WEIGHTS.jitter });
export const dateWeights = (p: DatePoints): DateWeights => ({ ...p, sounds: { ...p.sounds }, jitter: DEFAULT_DATE_WEIGHTS.jitter });
