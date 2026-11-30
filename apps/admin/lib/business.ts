import { parseDoc } from "@astro/copy";
import { formatDate } from "@astro/copy/dates";
import type { Db } from "@astro/db";
import { getSettings, HttpError, missingTokens, type TokenValues } from "@astro/server";

/** The business details the legal pages use, from the settings (effective date: the day it's published). */
export async function legalValues(db: Db, publishedOn: Date): Promise<TokenValues> {
  const s = await getSettings(db, ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email", "contact_email"] as const);
  return {
    business_name: s.business_name,
    business_uen: s.business_uen,
    business_address: s.business_address,
    dpo_name: s.dpo_name,
    dpo_email: s.dpo_email,
    support_email: s.contact_email,
    effective_date: formatDate(publishedOn)
  };
}

/**
 * A legal page may only be published once every business detail it uses is filled in (Settings → Business
 * details), so the live page never says "[not set]". Refuses with the list of what's missing.
 */
export async function requireLegalDetails(db: Db, kind: string, snapshot: Record<string, string>, now: Date): Promise<void> {
  if (kind !== "terms" && kind !== "privacy" && kind !== "guidelines") return;
  const raw = snapshot[`legal.${kind}`];
  if (raw === undefined) return;
  const parsed = parseDoc(raw);
  if (!parsed.ok) return;
  const missing = missingTokens(parsed.doc, await legalValues(db, now));
  if (missing.length) throw new HttpError(409, "missing_details", { missing });
}
