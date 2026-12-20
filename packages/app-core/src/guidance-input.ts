import { GUIDANCE_ROLES, type GuidanceRole } from "@astro/cards";
import { stripHidden } from "@astro/copy";
import { HttpError } from "@astro/server";
import { z } from "zod";

/**
 * A guidance card given with a logged draw (spec 2026-12-09 §6.5–6.6): drawn from Astro Oracle on the spot, or typed
 * from the person's own oracle deck in their own words. Typed text is checked here and stored as text only.
 */
export const GuidanceInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("astro"), role: z.enum(GUIDANCE_ROLES) }),
  z.object({ kind: z.literal("own"), role: z.enum(GUIDANCE_ROLES), deckName: z.string().max(200).optional(), cardName: z.string().max(200), message: z.string().max(600).optional() })
]);
export type GuidanceInput = z.infer<typeof GuidanceInput>;

export interface TypedGuidance {
  role: GuidanceRole;
  deckName: string | null;
  cardName: string;
  message: string | null;
}

/** One typed field: trimmed, within its limit, with no hidden or direction characters. Empty is null (or refused when required). */
export function field(text: string | undefined, max: number, required: boolean, code = "bad_guidance"): string | null {
  const t = (text ?? "").trim().replace(/\s+/g, " ");
  if (!t) {
    if (required) throw new HttpError(422, code);
    return null;
  }
  if (t.length > max || stripHidden(t) !== t) throw new HttpError(422, code);
  return t;
}

/** A typed oracle card, cleaned: deck ≤ 60, card 1–60, words ≤ 280. Throws 422 `bad_guidance` otherwise. */
export function typedGuidance(g: { role: GuidanceRole; deckName?: string; cardName: string; message?: string }): TypedGuidance {
  return { role: g.role, deckName: field(g.deckName, 60, false), cardName: field(g.cardName, 60, true)!, message: field(g.message, 280, false) };
}
