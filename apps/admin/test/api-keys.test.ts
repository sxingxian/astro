import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://app.example" }) }));
const { apiKeys } = await import("@/lib/api-keys");

afterEach(() => vi.unstubAllGlobals());
const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe("whether astro-api accepted the data keys", () => {
  it("reads yes/no from astro-api's health check", async () => {
    answer({ ok: true, keys: { ziwei: false, numbers: true } });
    expect(await apiKeys()).toEqual({ ziwei: false, numbers: true });
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("https://app.example/api/health");
  });

  it("says nothing when it can't tell: an older API, an error, or no answer", async () => {
    answer({ ok: true });
    expect(await apiKeys()).toBeNull();
    answer({ error: "server_error" }, 500);
    expect(await apiKeys()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await apiKeys()).toBeNull();
  });
});
