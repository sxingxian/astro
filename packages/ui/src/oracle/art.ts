// Astro Oracle line art (spec 2026-12-09 §5.3), drawn for Astro; edit here, then the review page.
// Each drawing is one stroked path in a 64 × 64 box plus one small gold planet. Path data only, never markup:
// faces render it as the `d` of a <path>, so nothing here can become HTML.
export interface OracleDrawing {
  d: string;
  /** The gold planet's centre. */
  planet: readonly [number, number];
}

export const oracleArt: Readonly<Record<string, OracleDrawing>> = {
  "oracle-courage": { d: "M8 50h48 M18 50a14 14 0 0 1 28 0 M32 14v26 M25 21l7-7 7 7", planet: [50, 14] },
  "oracle-joy": { d: "M21 32a11 11 0 1 0 22 0a11 11 0 1 0 -22 0 M32 9v7 M32 48v7 M9 32h7 M48 32h7 M16 16l5 5 M43 43l5 5 M16 48l5-5 M43 21l5-5 M27 34q5 5 10 0", planet: [54, 10] },
  "oracle-voice": { d: "M12 26v12h8l11 9V17l-11 9z M39 25q5 7 0 14 M45 19q10 13 0 26 M51 13q15 19 0 38", planet: [56, 52] },
  "oracle-play": { d: "M32 8l14 18-14 22-14-22z M18 26h28 M32 8v40 M32 48q-6 4 0 8t0 6", planet: [12, 12] },
  "oracle-focus": { d: "M12 32a20 20 0 1 0 40 0a20 20 0 1 0 -40 0 M21 32a11 11 0 1 0 22 0a11 11 0 1 0 -22 0 M32 4v9 M32 51v9 M4 32h9 M51 32h9", planet: [32, 32] },
  "oracle-warmth": { d: "M32 14c7 8 10 13 10 20a10 10 0 0 1-20 0c0-6 4-9 6-14 2 4 4 6 4 9 M10 40q4 16 22 16t22-16", planet: [52, 12] },
  "oracle-begin": { d: "M12 54h40 M32 54V30 M32 40q-12 0-14-12 12 0 14 12 M32 34q10 0 14-12-12 0-14 12", planet: [50, 12] },
  "oracle-vitality": { d: "M4 34h12l5-12 8 24 6-18 4 6h21", planet: [52, 16] },
  "oracle-confidence": { d: "M6 54l18-28 8 10 9-15 17 33z M41 21V8l11 4-11 4", planet: [14, 14] },
  "oracle-generosity": { d: "M8 36q10 14 24 14t24-14 M22 14v10 M32 8v14 M42 14v10 M18 30l4 4 M46 30l-4 4", planet: [32, 40] },
  "oracle-boldness": { d: "M6 40h18 M40 40h18 M20 56L44 8 M44 8l-12 4 M44 8l2 12", planet: [12, 14] },
  "oracle-celebrate": { d: "M32 8v12 M32 44v12 M8 32h12 M44 32h12 M15 15l8 8 M41 41l8 8 M15 49l8-8 M41 23l8-8 M28 32a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", planet: [52, 54] },
  "oracle-effort": { d: "M6 54h13v-11h13v-11h13v-11h13", planet: [52, 14] },
  "oracle-rest": { d: "M38 10a20 20 0 1 0 16 30a16 16 0 1 1-16-30z M8 56h48", planet: [14, 14] },
  "oracle-release": { d: "M10 50q12-12 26-4 M30 22q6-7 12 0 q6-7 12 0 M22 32q4-5 8 0 q4-5 8 0", planet: [12, 12] },
  "oracle-intuition": { d: "M6 32q26-26 52 0q-26 26-52 0z M23 32a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", planet: [32, 32] },
  "oracle-tenderness": { d: "M32 52C14 40 8 30 14 21s15-5 18 3c3-8 12-12 18-3s0 19-18 31z", planet: [50, 10] },
  "oracle-patience": { d: "M20 8h24 M20 56h24 M22 8c0 14 20 16 20 24s-20 10-20 24 M42 8c0 14-20 16-20 24s20 10 20 24", planet: [32, 47] },
  "oracle-dream": { d: "M14 44a8 8 0 0 1 3-15a12 12 0 0 1 23-3a9 9 0 0 1 6 18z M48.0 6.0L49.4 10.6L54.0 12.0L49.4 13.4L48.0 18.0L46.6 13.4L42.0 12.0L46.6 10.6z", planet: [16, 56] },
  "oracle-tides": { d: "M4 30q7-7 14 0t14 0 14 0 14 0 M4 41q7-7 14 0t14 0 14 0 14 0 M4 52q7-7 14 0t14 0 14 0 14 0", planet: [48, 12] },
  "oracle-reflection": { d: "M6 32l15-18 10 12 9-8 18 14z M6 32h52 M6 32l15 18 10-12 9 8 18-14", planet: [50, 10] },
  "oracle-softness": { d: "M32 8c9 13 15 21 15 30a15 15 0 0 1-30 0c0-9 6-17 15-30z M26 40q2 6 8 7", planet: [52, 12] },
  "oracle-mystery": { d: "M10 32a22 22 0 1 0 44 0a22 22 0 1 0 -44 0 M26 26a6 6 0 1 1 9 5c-3 2-3 4-3 7", planet: [32, 45] },
  "oracle-renewal": { d: "M50 32a18 18 0 1 1-7-14 M43 9v9h9 M32 46v-12 M32 38q-7 0-8-7 7 0 8 7", planet: [54, 54] },
  "oracle-stillness": { d: "M22 22a10 10 0 1 0 20 0a10 10 0 1 0 -20 0 M8 42h48 M15 48h34 M23 54h18", planet: [32, 22] },
  "oracle-comfort": { d: "M16 30h28v10a14 14 0 0 1-28 0z M44 32h4a5 5 0 0 1 0 10h-5 M24 13q-3 4 0 8 M32 11q-3 4 0 8 M40 13q-3 4 0 8 M12 58h40", planet: [54, 10] },
  "oracle-hope": { d: "M6 56q26-22 52 0 M32.0 9.0L34.8 19.2L45.0 22.0L34.8 24.8L32.0 35.0L29.2 24.8L19.0 22.0L29.2 19.2z", planet: [50, 40] },
  "oracle-wish": { d: "M8 56L34 30 M14 58L36 36 M46.0 9.0L48.5 17.5L57.0 20.0L48.5 22.5L46.0 31.0L43.5 22.5L35.0 20.0L43.5 17.5z", planet: [14, 14] },
  "oracle-vision": { d: "M10 42l30-15 4 9-30 15z M40 27l7-3 4 9-7 3 M22 46l-6 12 M28 44l6 14", planet: [54, 10] },
  "oracle-wonder": { d: "M30.0 14.0L33.5 28.5L48.0 32.0L33.5 35.5L30.0 50.0L26.5 35.5L12.0 32.0L26.5 28.5z M51.0 6.0L52.4 10.6L57.0 12.0L52.4 13.4L51.0 18.0L49.6 13.4L45.0 12.0L49.6 10.6z M12.0 47.0L13.1 50.9L17.0 52.0L13.1 53.1L12.0 57.0L10.9 53.1L7.0 52.0L10.9 50.9z", planet: [52, 50] },
  "oracle-purpose": { d: "M16 32a16 16 0 1 0 32 0a16 16 0 1 0 -32 0 M32 6v52 M6 32h52 M32 6l5 13-5-4-5 4z", planet: [48, 48] },
  "oracle-clarity": { d: "M32 6l17 18-17 34-17-34z M15 24h34 M26 24l6 34 6-34", planet: [52, 52] },
  "oracle-inspiration": { d: "M24 38a12 12 0 1 1 16 0v6H24z M26 50h12 M28 56h8 M32 4v6 M12 12l5 5 M52 12l-5 5 M6 30h6 M52 30h6", planet: [32, 28] },
  "oracle-faith": { d: "M28 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M32 18v38 M22 28h20 M12 40q2 16 20 16t20-16 M12 40l-3 5 M52 40l3 5", planet: [52, 12] },
  "oracle-becoming": { d: "M32 32a4 4 0 0 1 4 4a8 8 0 0 1-8 8a12 12 0 0 1-12-12a16 16 0 0 1 16-16a20 20 0 0 1 20 20a24 24 0 0 1-24 24", planet: [54, 10] },
  "oracle-possibility": { d: "M32 58V36 M32 36L14 14 M32 36L50 14 M32 36V8 M14 14l-1 7 M14 14l7 1 M50 14l1 7 M50 14l-7 1", planet: [32, 8] },
  "oracle-calling": { d: "M6 58L28 30 M58 58L36 30 M28 30h8 M32 58v-6 M32 46v-5 M32 37v-3 M32.0 6.0L33.8 12.2L40.0 14.0L33.8 15.8L32.0 22.0L30.2 15.8L24.0 14.0L30.2 12.2z", planet: [52, 40] },
  "oracle-horizon": { d: "M4 38h56 M16 38a16 16 0 0 1 32 0 M10 46h44 M18 54h28", planet: [54, 12] },
  "oracle-curiosity": { d: "M13 26a15 15 0 1 0 30 0a15 15 0 1 0 -30 0 M39 37l15 15 M23 21a5 5 0 1 1 7 4c-2 1-2 2-2 4", planet: [28, 34] },
  "oracle-connection": { d: "M9 32a12 12 0 1 0 24 0a12 12 0 1 0 -24 0 M31 32a12 12 0 1 0 24 0a12 12 0 1 0 -24 0", planet: [32, 32] },
  "oracle-boundaries": { d: "M10 18v34 M22 18v34 M42 18v34 M54 18v34 M6 26h52 M6 44h52", planet: [32, 35] },
  "oracle-belonging": { d: "M28 17a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M42.7 25.5a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M42.7 42.5a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M28 51a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M13.3 42.5a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M13.3 25.5a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M26 34a6 6 0 1 0 12 0a6 6 0 1 0 -12 0", planet: [32, 34] },
  "oracle-forgiveness": { d: "M12 54q20-14 38-40 M22 46q-9-1-12-10 9 1 12 10 M30 39q-9-1-12-10 9 1 12 10 M38 31q-8-2-10-11 8 2 10 11 M26 44q1-9 10-12-1 9-10 12 M34 37q1-9 10-12-1 9-10 12", planet: [52, 10] },
  "oracle-balance": { d: "M32 10v42 M12 18h40 M12 18l-8 16h16z M52 18l-8 16h16z M20 56h24", planet: [32, 10] },
  "oracle-trust": { d: "M4 46h56 M8 46q24-30 48 0 M16 46v-9 M24 46v-14 M32 46v-16 M40 46v-14 M48 46v-9", planet: [52, 12] },
  "oracle-gratitude": { d: "M32.0 17.0Q43.0 8.9 41.5 22.5 M41.5 22.5Q54.0 28.0 41.5 33.5 M41.5 33.5Q43.0 47.1 32.0 39.0 M32.0 39.0Q21.0 47.1 22.5 33.5 M22.5 33.5Q10.0 28.0 22.5 22.5 M22.5 22.5Q21.0 8.9 32.0 17.0 M32 39v21 M32 54q-7-2-9-7", planet: [32, 28] },
  "oracle-kinship": { d: "M22 20a10 10 0 1 0 20 0a10 10 0 1 0 -20 0 M12 30a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M34 30a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M32 36v16 M32 52q-9 2-13 6 M32 52q9 2 13 6 M32 52v6", planet: [52, 10] },
  "oracle-listening": { d: "M26 32a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M18 20q-8 12 0 24 M11 13q-13 19 0 38 M46 20q8 12 0 24 M53 13q13 19 0 38", planet: [32, 32] },
  "oracle-return": { d: "M52 32a20 20 0 1 1-20-20 M32 12l-7-7 M32 12l-7 7", planet: [52, 32] },
  "oracle-exchange": { d: "M10 24h40 M42 16l8 8-8 8 M54 42H14 M22 34l-8 8 8 8", planet: [32, 33] },
  "oracle-devotion": { d: "M25 32h14v24H25z M32 32v-4 M32 28c-5-5-5-12 0-17 5 5 5 12 0 17 M18 56h28", planet: [50, 12] },
  "oracle-home": { d: "M8 30L32 10l24 20 M14 26v30h36V26 M27 56V41h10v15", planet: [44, 34] }
};
