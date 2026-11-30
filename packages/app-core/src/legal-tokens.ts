import { formatDate } from "@astro/copy/dates";
import type { AnyDb } from "@astro/db";
import { fillTokens, getSettings, type TokenValues } from "@astro/server";
import { loadLegalPage, type LegalPage } from "./legal";

export { fillTokens, missingTokens, TOKENS, type Token, type TokenValues } from "@astro/server";

/** The business details from the portal's settings, and the page's effective date ("01 Jan 2016"), or none. */
export async function businessValues(db: AnyDb, effective: Date | null): Promise<TokenValues> {
  const s = await getSettings(db, ["business_name", "business_uen", "business_address", "dpo_name", "dpo_email", "contact_email"] as const);
  return {
    business_name: s.business_name,
    business_uen: s.business_uen,
    business_address: s.business_address,
    dpo_name: s.dpo_name,
    dpo_email: s.dpo_email,
    support_email: s.contact_email,
    effective_date: effective ? formatDate(effective) : ""
  };
}

/** A legal page with its business details filled in. A preview shows today as its effective date. */
export async function loadLegalWithDetails(db: AnyDb, page: LegalPage, previewId: string | null | undefined, now: Date) {
  const p = await loadLegalPage(db, page, previewId);
  const values = await businessValues(db, previewId ? now : p.publishedAt);
  return { ...p, doc: fillTokens(p.doc, values) };
}
