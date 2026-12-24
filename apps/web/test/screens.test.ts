import { describe, expect, it } from "vitest";
import { dataPath, skeletonFor } from "../src/screens";

describe("dataPath", () => {
  it("gives the same data address each screen asks for", () => {
    expect(dataPath("/today")).toBe("/api/today");
    expect(dataPath("/journal")).toBe("/api/journal?filter=all&month=now");
    expect(dataPath("/journal?filter=oracle&month=2026-11&day=2026-11-03")).toBe("/api/journal?filter=oracle&month=2026-11");
    expect(dataPath("/journal?filter=nonsense&month=x")).toBe("/api/journal?filter=all&month=now");
    expect(dataPath("/journal/patterns")).toBe("/api/patterns?range=30d");
    expect(dataPath("/journal/patterns?range=90d")).toBe("/api/patterns?range=90d");
    expect(dataPath("/account")).toBe("/api/account");
    expect(dataPath("/desk")).toBe("/api/desk");
    expect(dataPath("/desk/log")).toBe("/api/reader/log");
    expect(dataPath("/desk/log?after=x%20y")).toBe("/api/reader/log?after=x%20y");
    expect(dataPath("/desk/log/abc")).toBe("/api/reader/log/abc");
    expect(dataPath("/desk/9f0c2b1e-0000-4000-8000-000000000001")).toBe("/api/desk/9f0c2b1e-0000-4000-8000-000000000001");
    expect(dataPath("/desk/9f0c2b1e-0000-4000-8000-000000000001/pick")).toBe("/api/desk/9f0c2b1e-0000-4000-8000-000000000001");
    expect(dataPath("/desk/earnings")).toBe("/api/desk/earnings");
    expect(dataPath("/desk/profile")).toBe("/api/desk");
    expect(dataPath("/reading/r%201")).toBe("/api/reading/r%201");
    expect(dataPath("/reading/r1/verify")).toBe("/api/reading/r1");
    expect(dataPath("/check-in/c1")).toBe("/api/check-in/c1");
    expect(dataPath("/terms")).toBe("/api/legal/terms");
    expect(dataPath("/privacy")).toBe("/api/legal/privacy");
    expect(dataPath("/reader-guidelines")).toBe("/api/legal/guidelines");
    expect(dataPath("/invite")).toBe("/api/invite");
    expect(dataPath("/offer")).toBe("/api/offer");
    expect(dataPath("/ask")).toBe("/api/ask/options");
    expect(dataPath("/ask?cancelled=1")).toBe("/api/ask/options");
    expect(dataPath("/ask/9f0c2b1e-0000-4000-8000-000000000001")).toBe("/api/ask/9f0c2b1e-0000-4000-8000-000000000001");
    expect(dataPath("/ask/9f0c2b1e-0000-4000-8000-000000000001/pick")).toBe("/api/ask/9f0c2b1e-0000-4000-8000-000000000001");
  });

  it("gives nothing for screens without data to wait for", () => {
    for (const p of ["/draw/one", "/draw/three", "/desk/log/new", "/sign-in", "/nowhere"]) expect(dataPath(p)).toBeNull();
  });
});

describe("skeletonFor", () => {
  it("shapes the placeholder like the screen it stands for", () => {
    expect(skeletonFor("/today")).toBe("cards");
    expect(skeletonFor("/desk")).toBe("cards");
    expect(skeletonFor("/journal")).toBe("list");
    expect(skeletonFor("/desk/log")).toBe("list");
    expect(skeletonFor("/journal/patterns")).toBe("cards");
    expect(skeletonFor("/reading/r1")).toBe("reading");
    expect(skeletonFor("/account")).toBe("form");
    expect(skeletonFor("/check-in/c1")).toBe("form");
    expect(skeletonFor("/desk/log/abc")).toBe("form");
    expect(skeletonFor("/desk/9f0c2b1e-0000-4000-8000-000000000001")).toBe("reading");
    expect(skeletonFor("/desk/9f0c2b1e-0000-4000-8000-000000000001/pick")).toBe("cards");
    expect(skeletonFor("/desk/earnings")).toBe("list");
    expect(skeletonFor("/desk/profile")).toBe("form");
    expect(skeletonFor("/terms")).toBe("text");
    expect(skeletonFor("/ask")).toBe("form");
    expect(skeletonFor("/ask/r1")).toBe("reading");
    expect(skeletonFor("/ask/r1/pick")).toBe("cards");
  });
});
