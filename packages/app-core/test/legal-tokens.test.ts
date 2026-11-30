import type { Doc } from "@astro/copy";
import { describe, expect, it } from "vitest";
import { fillTokens, missingTokens, TOKENS } from "../src/legal-tokens";

const doc: Doc = {
  v: 1,
  blocks: [
    { t: "h2", c: [{ t: "text", text: "About {business_name}" }] },
    { t: "p", c: [{ t: "text", text: "UEN {business_uen}, at {business_address}. Effective {effective_date}." }, { t: "text", text: "Write to {dpo_email}", href: "mailto:dpo@example.com" }] },
    { t: "ul", items: [[{ t: "text", text: "Ask {support_email} or {dpo_name}" }], [{ t: "text", text: "We use {cookies} and {Business_Name} as typed." }]] },
    { t: "divider" }
  ]
};
const values = { business_name: "Midnight Poetry Studio", business_uen: "", business_address: "1 Example Road", dpo_name: "Ana Lim", dpo_email: "dpo@example.com", support_email: "  ", effective_date: "30 Nov 2026" };

describe("legal tokens", () => {
  it("fills business details into a legal page and marks empty ones [not set]", () => {
    const out = fillTokens(doc, values);
    const text = JSON.stringify(out);
    expect(text).toContain("About Midnight Poetry Studio");
    expect(text).toContain("UEN [not set], at 1 Example Road. Effective 30 Nov 2026.");
    expect(text).toContain("Ask [not set] or Ana Lim");
    expect(text).toContain("Write to dpo@example.com");
    expect(out.blocks[3]).toEqual({ t: "divider" });
    expect(JSON.stringify(doc)).toContain("{business_name}"); // the original is untouched
  });

  it("leaves other curly-bracket words alone", () => {
    const text = JSON.stringify(fillTokens(doc, values));
    expect(text).toContain("We use {cookies} and {Business_Name} as typed.");
  });

  it("lists the details a page uses that are still empty", () => {
    expect(missingTokens(doc, values)).toEqual(["business_uen", "support_email"]);
    expect(missingTokens(doc, { ...values, business_uen: "202612345A", support_email: "hi@example.com" })).toEqual([]);
    expect(TOKENS).toEqual(["business_name", "business_uen", "business_address", "dpo_name", "dpo_email", "support_email", "effective_date"]);
  });
});
