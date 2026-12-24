import { afterEach, describe, expect, it, vi } from "vitest";
import { joinInflight, lastSeen, prefetch, remember, takeReady, within } from "../src/prefetch";

afterEach(() => vi.useRealTimers());

describe("prefetch", () => {
  it("shares one request for the same address, and hands the result to the screen once", async () => {
    const fetcher = vi.fn(async (path: string) => ({ path }));
    const a = prefetch("/api/today", fetcher);
    const b = prefetch("/api/today", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(joinInflight("/api/today")).toBe(a);
    await Promise.all([a, b]);
    expect(joinInflight("/api/today")).toBeUndefined();
    expect(takeReady("/api/today")).toEqual({ path: "/api/today" });
    expect(takeReady("/api/today")).toBeUndefined();
  });

  it("keeps nothing from a failed request", async () => {
    const p = prefetch("/api/account", async () => Promise.reject(new Error("401")));
    await expect(p).rejects.toThrow("401");
    expect(joinInflight("/api/account")).toBeUndefined();
    expect(takeReady("/api/account")).toBeUndefined();
  });

  it("forgets a result nobody picked up within a few seconds, so a later visit never shows old data", async () => {
    vi.useFakeTimers();
    await prefetch("/api/journal?filter=all", async () => ({ items: [] }));
    vi.advanceTimersByTime(5_001);
    expect(takeReady("/api/journal?filter=all")).toBeUndefined();
  });
});

describe("within", () => {
  it("ends when the work ends, or when the time is up, whichever comes first, and never throws", async () => {
    vi.useFakeTimers();
    let done = false;
    const slow = within(new Promise(() => {}), 600).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(599);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await slow;
    expect(done).toBe(true);
    await expect(within(Promise.reject(new Error("x")), 600)).resolves.toBeUndefined();
  });
});

describe("what a screen last showed", () => {
  it("is kept for ten minutes, but never for screens that send people on, or forms", () => {
    vi.useFakeTimers();
    for (const p of ["/api/today", "/api/ask/options?kind=reader", "/api/journal?filter=all", "/api/numbers/today/full"]) {
      remember(p, { p });
      expect(lastSeen(p), p).toEqual({ p });
    }
    for (const p of ["/api/ask/9f0c2b1e-0000-4000-8000-000000000001", "/api/reading/x", "/api/session", "/api/account", "/api/desk", "/api/own/options"]) {
      remember(p, { p });
      expect(lastSeen(p), p).toBeUndefined();
    }
    vi.advanceTimersByTime(10 * 60_000 + 1);
    expect(lastSeen("/api/today")).toBeUndefined();
  });
});
