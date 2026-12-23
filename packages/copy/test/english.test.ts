import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";

// Owner, 23 Dec 2026: with EN selected, no Chinese wording in the app. (The landing page keeps its language links and
// festival names on purpose; it isn't the app.)
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

describe("English app wording", () => {
  it("has no Chinese characters in any app default", () => {
    const mixed = Object.entries(app).filter(([, v]) => CJK.test(v.default)).map(([k]) => k);
    expect(mixed).toEqual([]);
  });
});
