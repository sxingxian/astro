import { describe, expect, it } from "vitest";
import { nextData, screenData } from "../src/screens";

const me = { signedIn: true, locale: "en", timeZone: "Asia/Singapore" };
const guest = { ...me, signedIn: false };
const P = "9f0c2b1e-0000-4000-8000-000000000001";

describe("screenData", () => {
  it("gives the same data addresses each screen asks for", () => {
    expect(screenData("/today", me)).toEqual(["/api/today"]);
    expect(screenData("/journal", me)).toEqual(["/api/journal?filter=all&month=now"]);
    expect(screenData("/journal?filter=oracle&month=2026-11&day=2026-11-03", me)).toEqual(["/api/journal?filter=oracle&month=2026-11"]);
    expect(screenData("/journal?filter=nonsense&month=x", me)).toEqual(["/api/journal?filter=all&month=now"]);
    expect(screenData("/journal/patterns", me)).toEqual(["/api/patterns?range=30d"]);
    expect(screenData("/journal/patterns?range=90d", me)).toEqual(["/api/patterns?range=90d"]);
    expect(screenData("/account", me)).toEqual(["/api/account"]);
    expect(screenData("/desk/log", me)).toEqual(["/api/reader/log"]);
    expect(screenData("/desk/log?after=x%20y", me)).toEqual(["/api/reader/log?after=x%20y"]);
    expect(screenData("/desk/log/abc", me)).toEqual(["/api/reader/log/abc"]);
    expect(screenData("/desk/9f0c2b1e-0000-4000-8000-000000000001", me)).toEqual(["/api/desk/9f0c2b1e-0000-4000-8000-000000000001"]);
    expect(screenData("/desk/9f0c2b1e-0000-4000-8000-000000000001/pick", me)).toEqual(["/api/desk/9f0c2b1e-0000-4000-8000-000000000001"]);
    expect(screenData("/desk/earnings", me)).toEqual(["/api/desk/earnings"]);
    expect(screenData("/desk/profile", me)).toEqual(["/api/desk"]);
    expect(screenData("/reading/r%201", me)).toEqual(["/api/reading/r%201"]);
    expect(screenData("/reading/r1/verify", me)).toEqual(["/api/reading/r1"]);
    expect(screenData("/check-in/c1", me)).toEqual(["/api/check-in/c1"]);
    expect(screenData("/terms", me)).toEqual(["/api/legal/terms"]);
    expect(screenData("/privacy", me)).toEqual(["/api/legal/privacy"]);
    expect(screenData("/reader-guidelines", me)).toEqual(["/api/legal/guidelines"]);
    expect(screenData("/invite", me)).toEqual(["/api/invite"]);
    expect(screenData("/offer", me)).toEqual(["/api/offer"]);
    expect(screenData("/ask/9f0c2b1e-0000-4000-8000-000000000001", me)).toEqual(["/api/ask/9f0c2b1e-0000-4000-8000-000000000001"]);
    expect(screenData("/ask/9f0c2b1e-0000-4000-8000-000000000001/pick", me)).toEqual(["/api/ask/9f0c2b1e-0000-4000-8000-000000000001"]);
  });

  it("gives nothing for screens without data to wait for", () => {
    for (const p of ["/draw/one", "/draw/three", "/sign-in", "/nowhere"]) expect(screenData(p, me)).toEqual([]);
    for (const p of ["/ask", "/numbers", "/chart", "/chart/people/new"]) expect(screenData(p, guest)).toEqual([]);
  });

  it("asks for a screen's sections along with it", () => {
    expect(screenData("/numbers", me)).toEqual(["/api/numbers/me", "/api/pass"]);
    expect(screenData("/numbers?pass=back", me)).toEqual(["/api/numbers/me", "/api/pass?back=1"]);
    expect(screenData("/chart", me)).toEqual(["/api/ziwei/me", "/api/ziwei/ask", "/api/ziwei/readings", "/api/ziwei/people", "/api/ziwei/pass"]);
    expect(screenData(`/chart/people/${P}`, me)).toEqual(["/api/ziwei/people", "/api/ziwei/me", "/api/ziwei/ask"]);
    expect(screenData(`/chart/year?person=${P}`, me)).toEqual(["/api/ziwei/people"]);
    expect(screenData(`/chart/reading/${P}`, me)).toEqual([`/api/ziwei/reading/${P}`]);
    expect(screenData(`/guidance/${P}`, me)).toEqual([`/api/draw/${P}`]);
    expect(screenData("/ask?cancelled=1", me)).toEqual(["/api/ask/options", "/api/ask/options?kind=reader"]);
    expect(screenData("/desk", me)).toEqual(["/api/desk", "/api/desk/reviews"]);
    expect(screenData("/today", guest)).toEqual(["/api/today?tz=Asia%2FSingapore"]);
    expect(screenData("/promise", { ...me, locale: "zh" })).toEqual(["/api/promise?locale=zh"]);
  });

  it("then asks for the day's page the pass opens", () => {
    expect(nextData("/api/pass", { active: null })).toBe("/api/numbers/today");
    expect(nextData("/api/pass?back=1", { active: { endsOn: "2027-01-01" } })).toBe("/api/numbers/today/full");
    expect(nextData("/api/ziwei/pass", { active: null })).toBeNull();
    expect(nextData("/api/ziwei/pass", { active: { endsOn: "2027-01-01" } })).toBe("/api/ziwei/day");
    expect(nextData("/api/today", { active: true })).toBeNull();
  });
});
