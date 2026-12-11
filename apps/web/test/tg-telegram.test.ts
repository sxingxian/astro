import { afterEach, describe, expect, it, vi } from "vitest";

// The /tg pages' bridge to Telegram (src/tg/telegram.ts), with a stand-in window.
interface Fake {
  posted: { type: string; data: Record<string, unknown> }[];
  url: string;
  listeners: ((e: { source: unknown; origin: string; data: unknown }) => void)[];
  win: Record<string, unknown>;
}

function fakeWindow(href: string, opts: { framed?: boolean } = {}): Fake {
  const u = new URL(href);
  const f: Fake = { posted: [], url: href, listeners: [], win: {} };
  const store = new Map<string, string>();
  const parent = opts.framed ? { postMessage: (s: string) => { const m = JSON.parse(s); f.posted.push({ type: m.eventType, data: m.eventData ?? {} }); } } : undefined;
  f.win = {
    location: { pathname: u.pathname, search: u.search, hash: u.hash },
    history: { state: null, replaceState: (_: unknown, __: string, url: string) => (f.url = url) },
    addEventListener: (_: string, l: Fake["listeners"][number]) => f.listeners.push(l),
    TelegramWebviewProxy: opts.framed ? undefined : { postEvent: (type: string, data: string) => f.posted.push({ type, data: JSON.parse(data) }) }
  };
  f.win.parent = parent ?? f.win;
  vi.stubGlobal("window", f.win);
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  return f;
}

const load = async () => {
  vi.resetModules();
  return import("../src/tg/telegram");
};
const hash = (platform = "ios", version = "9.1") => `#tgWebAppData=${encodeURIComponent("user=%7B%7D&hash=ab")}&tgWebAppVersion=${version}&tgWebAppPlatform=${platform}`;

afterEach(() => vi.unstubAllGlobals());

describe("launch data", () => {
  it("is kept in memory and taken out of the address on a /tg page", async () => {
    const f = fakeWindow(`https://astroapp.example/tg/ziwei?b=2${hash()}`);
    const tg = await load();
    tg.captureLaunch();
    expect(tg.launchData()).toEqual({ initData: "user=%7B%7D&hash=ab", version: "9.1", platform: "ios" });
    expect(f.url).toBe("/tg/ziwei?b=2");
    expect(f.posted.map((p) => p.type)).toEqual(["web_app_ready", "web_app_expand"]);
  });

  it("is ignored anywhere else in the app", async () => {
    fakeWindow(`https://astroapp.example/today${hash()}`);
    const tg = await load();
    tg.captureLaunch();
    expect(tg.launchData()).toBeNull();
  });
});

describe("secure storage", () => {
  it("is offered only on Telegram's phone apps from version 9.0", async () => {
    for (const [platform, version, ok] of [["ios", "9.0", true], ["android", "9.2", true], ["android", "8.0", false], ["tdesktop", "9.1", false], ["weba", "9.1", false]] as const) {
      fakeWindow(`https://astroapp.example/tg/numbers?b=1${hash(platform, version)}`);
      const tg = await load();
      tg.captureLaunch();
      expect(tg.secureStorage.available(), `${platform} ${version}`).toBe(ok);
    }
  });

  it("asks Telegram and matches its answer by request id", async () => {
    const f = fakeWindow(`https://astroapp.example/tg/ziwei?b=2${hash()}`);
    const tg = await load();
    tg.captureLaunch();
    const got = tg.secureStorage.get("astro_ziwei_birth");
    const req = f.posted.at(-1)!;
    expect(req.type).toBe("web_app_secure_storage_get_key");
    expect(req.data.key).toBe("astro_ziwei_birth");
    const receive = (f.win.Telegram as { WebView: { receiveEvent: (t: string, d: unknown) => void } }).WebView.receiveEvent;
    receive("secure_storage_key_received", { req_id: "someone-else", value: "nope" });
    receive("secure_storage_key_received", { req_id: req.data.req_id, value: "{\"a\":1}" });
    expect(await got).toBe("{\"a\":1}");
  });

  it("gives nothing when Telegram says it failed, and saves nothing off the phone apps", async () => {
    const f = fakeWindow(`https://astroapp.example/tg/ziwei?b=2${hash()}`);
    const tg = await load();
    tg.captureLaunch();
    const saved = tg.secureStorage.set("k", "v");
    const req = f.posted.at(-1)!;
    (f.win.Telegram as { WebView: { receiveEvent: (t: string, d: unknown) => void } }).WebView.receiveEvent("secure_storage_failed", { req_id: req.data.req_id, error: "UNSUPPORTED" });
    expect(await saved).toBe(false);

    const g = fakeWindow(`https://astroapp.example/tg/ziwei?b=2${hash("tdesktop")}`, { framed: true });
    const tg2 = await load();
    tg2.captureLaunch();
    const before = g.posted.length;
    expect(await tg2.secureStorage.set("k", "v")).toBe(false);
    expect(g.posted.length).toBe(before);
  });

  it("listens to the web client only from web.telegram.org, as the frame's parent", async () => {
    const f = fakeWindow(`https://astroapp.example/tg/ziwei?b=2${hash("ios")}`, { framed: true });
    const tg = await load();
    tg.captureLaunch();
    const got = tg.secureStorage.get("k");
    const req = f.posted.at(-1)!;
    const msg = (origin: string, source: unknown) => f.listeners.forEach((l) => l({ origin, source, data: JSON.stringify({ eventType: "secure_storage_key_received", eventData: { req_id: req.data.req_id, value: `from ${origin}` } }) }));
    msg("https://evil.example", f.win.parent);
    msg("https://web.telegram.org", {});
    msg("https://web.telegram.org", f.win.parent);
    expect(await got).toBe("from https://web.telegram.org");
  });
});

describe("payment sheet", () => {
  const fire = (f: Fake, type: string, data: Record<string, unknown>) =>
    (f.win.Telegram as { WebView: { receiveEvent: (t: string, d: unknown) => void } }).WebView.receiveEvent(type, data);

  it("opens an invoice link by its slug and resolves with how it closed, ignoring other invoices", async () => {
    const f = fakeWindow(`https://astroapp.example/tg/numbers?b=1${hash()}`);
    const tg = await load();
    tg.captureLaunch();
    const closed = tg.openInvoice("https://t.me/$AbC-1_x");
    expect(f.posted.at(-1)).toEqual({ type: "web_app_open_invoice", data: { slug: "AbC-1_x" } });
    fire(f, "invoice_closed", { slug: "other", status: "paid" });
    fire(f, "invoice_closed", { slug: "AbC-1_x", status: "cancelled" });
    expect(await closed).toBe("cancelled");
  });

  it("refuses any other link, and old Telegram apps", async () => {
    fakeWindow(`https://astroapp.example/tg/numbers?b=1${hash("ios", "6.0")}`);
    let tg = await load();
    tg.captureLaunch();
    expect(await tg.openInvoice("https://t.me/$AbC")).toBe("failed");
    const f = fakeWindow(`https://astroapp.example/tg/numbers?b=1${hash()}`);
    tg = await load();
    tg.captureLaunch();
    for (const bad of ["https://evil.example/$AbC", "https://t.me/AbC", "http://t.me/$AbC", "https://t.me/$A/../x"]) expect(await tg.openInvoice(bad)).toBe("failed");
    expect(f.posted.some((p) => p.type === "web_app_open_invoice")).toBe(false);
  });
});
