import { describe, expect, it } from "vitest";
import { noContact } from "../src/contact";

describe("noContact", () => {
  it("refuses contact details in free text", () => {
    for (const bad of ["mail me at a@b.co", "call 9123 4567", "+65 6123 4567", "see www.example.com", "https://x.io", "find me on example.com", "HTTP://X.IO"]) expect(noContact(bad), bad).toBe(false);
    for (const ok of ["The Three of Cups asks you to celebrate.", "Trust the 7 days ahead", "Version 2.0 of you", "Rest. Then begin.", "e.g. a small step"]) expect(noContact(ok), ok).toBe(true);
  });
});
