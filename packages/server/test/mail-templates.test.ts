import { describe, expect, it } from "vitest";
import { aiKeyChangedEmail, aiServiceDeletedEmail, inviteEmail, manualRefundEmail, priceChangedEmail, readingReadyEmail, refundedEmail, verifyEmail, type EmailT } from "../src/mail-templates";

describe("email templates", () => {
  it("default to the launch wording", () => {
    const m = verifyEmail("a@example.com", "https://x.test/v");
    expect(m.subject).toBe("Confirm your email for Astro");
    expect(m.text).toBe("Confirm your email\n\nWelcome to Astro. Confirm your email address to finish creating your account.\nThis link expires in one hour.\n\nhttps://x.test/v\n");
    expect(m.html).toContain("You&#39;re receiving this because of activity on your Astro account.");
    const inv = inviteEmail("a@example.com", "moderator", "https://x.test/i", new Date("2026-12-01T00:00:00Z"));
    expect(inv.text).toContain("You're invited to join Astro as a moderator");
    expect(inv.text).toContain("This invitation expires on 01 Dec 2026.");
    expect(aiKeyChangedEmail("o@example.com", { service: "OpenAI", last4: "abcd", by: "b@example.com", at: new Date("2026-12-01T00:00:00Z") }).text).toContain("The key for OpenAI was replaced by b@example.com on 01 Dec 2026. It now ends in abcd.");
    const del = aiServiceDeletedEmail("o@example.com", { service: "Groq", by: "b@example.com", at: new Date("2026-12-01T00:00:00Z") });
    expect(del.subject).toBe("Astro: an AI service was deleted");
    expect(del.text).toContain("Groq was deleted by b@example.com on 01 Dec 2026, and its key was erased.");
  });

  it("use published wording, filled and escaped", () => {
    const t: EmailT = (key, values) => (key === "email.verify.title" ? "<b>Hello</b>" : key === "email.invite.title" ? `Join as ${values?.role}` : "x");
    expect(verifyEmail("a@example.com", "https://x.test/v", t).html).toContain("&lt;b&gt;Hello&lt;/b&gt;");
    expect(inviteEmail("a@example.com", "admin", "https://x.test/i", new Date(), t).subject).toBe("x");
    expect(inviteEmail("a@example.com", "admin", "https://x.test/i", new Date(), t).text).toContain("Join as x");
  });

  it("tell the person their reading is ready without its question or text, linking only to it", () => {
    const m = readingReadyEmail("p@example.com", "three", new Date("2026-11-29T01:00:00Z"), "https://astroapp.test/ask/r1");
    expect(m.subject).toBe("Your reading is ready");
    expect(m.text).toContain("Your Three pairs reading from 29 Nov 2026 has been written and checked by two other AI services.");
    expect(m.html.match(/href="([^"]+)"/g)).toEqual(['href="https://astroapp.test/ask/r1"']);
    expect(m.text).toContain("For your privacy, this email doesn't include your question or the reading.");
  });

  it("tell the person they've been refunded, with the amount", () => {
    const m = refundedEmail("p@example.com", "S$ 4.00", "https://astroapp.test/journal");
    expect(m.subject).toBe("You've been refunded");
    expect(m.text).toContain("refunded your payment of S$ 4.00 in full");
    expect(m.text).toContain("5–10 days");
  });

  it("tell the owner about a price change and a manual refund", () => {
    const at = new Date("2026-11-29T01:00:00Z");
    expect(priceChangedEmail("o@example.com", { changes: [{ what: "AI reading · Three pairs · SGD", from: "S$ 7.00", to: "S$ 8.00" }], by: "o@example.com", at }).text).toContain("AI reading · Three pairs · SGD changed from S$ 7.00 to S$ 8.00 by o@example.com on 29 Nov 2026.");
    const many = priceChangedEmail("o@example.com", { changes: [{ what: "AI reading, One card (Test)", from: "not set", to: "S$ 5.50" }, { what: "AI reading, Three pairs (Test)", from: "US$ 5.00", to: "US$ 5.50" }], by: "o@example.com", at });
    expect(many.subject).toBe("Astro: 2 prices were changed");
    expect(many.text).toContain("2 prices were changed\n\nChanged by o@example.com on 29 Nov 2026:\nAI reading, One card (Test): not set to S$ 5.50\nAI reading, Three pairs (Test): US$ 5.00 to US$ 5.50\nIf this wasn't you");
    expect(many.html).toContain("AI reading, Three pairs (Test): US$ 5.00 to US$ 5.50");
    expect(manualRefundEmail("o@example.com", { amount: "US$ 3.00", account: "p@example.com", by: "a@example.com", reason: "Problem reported by the person", at }).text).toContain("a@example.com refunded US$ 3.00 to p@example.com on 29 Nov 2026. Reason: Problem reported by the person.");
  });
});

import * as m from "../src/mail-templates";

describe("reader reading emails", () => {
  const to = "r@example.com";
  const url = "https://astroapp.test/desk";
  const all = () => [
    m.readerOfferedEmail(to, "Mei", "three", 12, url),
    m.readerQueueDigestEmail(to, 3, url),
    m.readerHoldEndingEmail(to, url),
    m.readerFollowUpEmail(to, url),
    m.readerFlaggedEmail(to, url),
    m.readerReassignedEmail(to),
    m.readerAssignedEmail(to, "Mei", "one", url),
    m.readerReadyEmail(to, "three", new Date("2026-11-30T12:00:00Z"), url),
    m.followUpAnsweredEmail(to, url),
    m.followUpDelayedEmail(to),
    m.payoutMarkedEmail(to, "Nov 2026", "SGD 120.00, USD 40.00"),
    m.ownerNoReaderEmail(to, "R-1A2B"),
    m.ownerFollowUpMissedEmail(to, "R-1A2B"),
    m.ownerProfileWaitingEmail(to, "Luna")
  ];

  it("never puts the question or an email address in reader emails", () => {
    for (const mail of all()) {
      expect(mail.to).toBe(to);
      expect(mail.subject.length).toBeGreaterThan(0);
      expect(`${mail.subject}${mail.text}${mail.html}`, mail.subject).not.toContain("@");
    }
  });

  it("names only the person's first name and the timing in an offer", () => {
    const o = m.readerOfferedEmail(to, "Mei", "three", 12, url);
    expect(o.text).toContain("Mei");
    expect(o.text).toContain("12");
    expect(o.text).toContain(url);
  });

  it("escapes names in HTML", () => {
    expect(m.ownerProfileWaitingEmail(to, "<b>x</b>").html).not.toContain("<b>x</b>");
  });
});
