import { afterEach, describe, expect, it, vi } from "vitest";
import { isStaleChunk } from "../src/stale";

/** A fresh copy of the module, as after the page loads again. */
const freshPage = async () => {
  vi.resetModules();
  return (await import("../src/stale")).reloadOnce;
};

describe("stale screen files after a deploy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("recognises the missing-file errors Chrome, Firefox and Safari give, and nothing else", () => {
    expect(isStaleChunk(new TypeError("Failed to fetch dynamically imported module: https://astroapp.midnightpoetry.studio/assets/Journal-DLKQNd60.js"))).toBe(true);
    expect(isStaleChunk(new TypeError("error loading dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(isStaleChunk(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isStaleChunk(new Error("Unable to preload CSS for /assets/a.css"))).toBe(true);
    expect(isStaleChunk(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isStaleChunk("Failed to fetch dynamically imported module")).toBe(false);
  });

  it("reloads once per page, not again within 30 seconds of the last reload, then again after", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const store = new Map<string, string>();
    const reload = vi.fn();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    vi.stubGlobal("window", { location: { reload } });
    let reloadOnce = await freshPage();
    expect(reloadOnce()).toBe(true);
    expect(reloadOnce()).toBe(true); // the error screen asking too: the same reload
    expect(reload).toHaveBeenCalledTimes(1);
    reloadOnce = await freshPage();
    expect(reloadOnce()).toBe(false); // still missing after the reload: show Try again
    vi.advanceTimersByTime(30_000);
    reloadOnce = await freshPage();
    expect(reloadOnce()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("never reloads offline, so the screen's Try again shows instead of the browser's error page", async () => {
    const reloadOnce = await freshPage();
    const reload = vi.fn();
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal("window", { location: { reload } });
    expect(reloadOnce()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("never reloads without storage, since nothing could stop a loop", async () => {
    const reloadOnce = await freshPage();
    const reload = vi.fn();
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => undefined });
    vi.stubGlobal("window", { location: { reload } });
    expect(reloadOnce()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
