import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOST, KEY, URLS, run } from "./indexnow.mjs";

const quiet = { log() {}, warn() {}, error() {} };

describe("indexnow", () => {
  it("posts every page in both languages with the key that the site serves", async () => {
    let sent;
    const code = await run({ log: quiet, env: {}, fetchFn: async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(null, { status: 202 }); } });
    expect(code).toBe(0);
    expect(sent.url).toBe("https://api.indexnow.org/indexnow");
    expect(sent.body).toEqual({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: URLS });
    expect(URLS).toHaveLength(10);
    expect(URLS).toContain("https://astro.midnightpoetry.studio/zh/zi-wei-dou-shu/");
    expect(readFileSync(new URL(`../public/${KEY}.txt`, import.meta.url), "utf8")).toBe(KEY);
  });

  it("never fails the deploy", async () => {
    expect(await run({ log: quiet, env: {}, fetchFn: async () => { throw new TypeError("fetch failed"); } })).toBe(0);
    expect(await run({ log: quiet, env: {}, fetchFn: async () => new Response(null, { status: 500 }) })).toBe(0);
  });

  it("can be switched off", async () => {
    let called = false;
    expect(await run({ log: quiet, env: { INDEXNOW: "off" }, fetchFn: async () => { called = true; return new Response(); } })).toBe(0);
    expect(called).toBe(false);
  });
});
