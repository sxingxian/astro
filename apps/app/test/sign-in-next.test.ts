import { describe, expect, it } from "vitest";
import { needsSignIn, nextFrom, signInFor } from "../lib/sign-in-next";

describe("screens that need sign-in", () => {
  it("names the signed-in-only screens", () => {
    for (const p of ["/journal", "/journal/patterns", "/account", "/check-in/abc", "/desk", "/desk/log", "/desk/log/new", "/desk/log/x1", "/ask/r1", "/ask/r1/pick", "/desk/9f0c2b1e-0000-4000-8000-000000000001", "/desk/9f0c2b1e-0000-4000-8000-000000000001/pick", "/desk/earnings", "/desk/profile", "/season/draw/lny-2027", "/season/9f0c2b1e-0000-4000-8000-000000000001", "/season/9f0c2b1e-0000-4000-8000-000000000001/ask"]) expect(needsSignIn(p), p).toBe(true);
  });
  it("leaves screens guests can open", () => {
    for (const p of ["/today", "/ask", "/draw/one", "/draw/three", "/reading/abc", "/terms", "/sign-in", "/invite", "/offer"]) expect(needsSignIn(p), p).toBe(false);
  });
  it("sends to sign-in with the way back", () => {
    expect(signInFor("/journal?filter=one")).toBe("/sign-in?next=%2Fjournal%3Ffilter%3Done");
  });
});

describe("where to go after signing in", () => {
  it("returns to the screen that asked for sign-in", () => {
    expect(nextFrom("?next=%2Fjournal")).toBe("/journal");
    expect(nextFrom("?next=%2Fjournal%3Ffilter%3Done")).toBe("/journal?filter=one");
  });
  it("refuses anything that could leave Astro or isn't a signed-in screen", () => {
    for (const bad of ["//evil.com/journal", "https://evil.com/journal", "/\\evil.com/journal", "javascript:alert(1)", "/today", "journal", ""]) expect(nextFrom(`?next=${encodeURIComponent(bad)}`), bad).toBeNull();
    expect(nextFrom("")).toBeNull();
  });
});
