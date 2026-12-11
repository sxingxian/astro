/**
 * The little of Telegram's Mini App bridge the /tg pages need, written here rather than loading Telegram's script
 * (no third-party code on a page that handles birth details). Event names follow Telegram's Mini Apps platform
 * (https://core.telegram.org/api/web-events): phones call `window.Telegram.WebView.receiveEvent` and are posted to
 * through `TelegramWebviewProxy`; Telegram's web client runs the page in a frame and talks with postMessage.
 */

const WEB_ORIGIN = "https://web.telegram.org";

interface Launch {
  initData: string;
  version: string;
  platform: string;
}

let launch: Launch | null = null;
const KEPT = "astro-tg-launch";

/**
 * Called once on page load, before the router: keeps Telegram's launch data (in the address after #) in memory and
 * removes it from the address, so it isn't left in history or copied with the link.
 */
export function captureLaunch(): void {
  if (!window.location.pathname.startsWith("/tg/")) return;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const initData = hash.get("tgWebAppData");
  if (initData) {
    launch = { initData, version: hash.get("tgWebAppVersion") ?? "0", platform: hash.get("tgWebAppPlatform") ?? "unknown" };
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    // Kept for this tab only, so reloading the page inside Telegram still works (Metadosi refuses it after an hour).
    try {
      sessionStorage.setItem(KEPT, JSON.stringify(launch));
    } catch {
      /* storage off: a reload asks to open the page again */
    }
  } else {
    try {
      const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as Launch | null;
      if (kept && typeof kept.initData === "string") launch = kept;
    } catch {
      /* nothing kept */
    }
  }
  if (!launch) return;
  listen();
  post("web_app_ready");
  post("web_app_expand");
}

export const launchData = () => launch;

/** Whether this Telegram app speaks at least that Mini Apps version ("9.0" > "8.3"). */
export function atLeast(version: string): boolean {
  const a = (launch?.version ?? "0").split(".").map(Number);
  const b = version.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d > 0;
  }
  return true;
}

type Handler = (data: Record<string, unknown>) => void;
const handlers = new Map<string, Set<Handler>>();

function receive(type: unknown, data: unknown) {
  if (typeof type !== "string") return;
  for (const h of handlers.get(type) ?? []) h(data && typeof data === "object" ? (data as Record<string, unknown>) : {});
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  const w = window as unknown as { Telegram?: { WebView?: { receiveEvent?: unknown } }; TelegramGameProxy?: { receiveEvent?: unknown } };
  w.Telegram ??= {};
  w.Telegram.WebView ??= {};
  w.Telegram.WebView.receiveEvent = receive;
  w.TelegramGameProxy ??= {};
  w.TelegramGameProxy.receiveEvent = receive;
  window.addEventListener("message", (e) => {
    // Only Telegram's web client, as the frame's parent, may talk to the page this way.
    if (e.source !== window.parent || e.origin !== WEB_ORIGIN || typeof e.data !== "string") return;
    try {
      const m = JSON.parse(e.data) as { eventType?: unknown; eventData?: unknown };
      receive(m.eventType, m.eventData);
    } catch {
      /* not for us */
    }
  });
}

function post(type: string, data?: Record<string, unknown>): boolean {
  const w = window as unknown as { TelegramWebviewProxy?: { postEvent(t: string, d: string): void }; external?: { notify?(s: string): void } };
  try {
    if (window.parent !== window) {
      window.parent.postMessage(JSON.stringify({ eventType: type, eventData: data }), WEB_ORIGIN);
      return true;
    }
    if (w.TelegramWebviewProxy) {
      w.TelegramWebviewProxy.postEvent(type, JSON.stringify(data ?? {}));
      return true;
    }
    if (typeof w.external?.notify === "function") {
      w.external.notify(JSON.stringify({ eventType: type, eventData: data }));
      return true;
    }
  } catch {
    /* not inside Telegram */
  }
  return false;
}

/** Closes the page and goes back to the chat. */
export const closePage = () => post("web_app_close");

/** One request with a reply, matched on req_id; null when Telegram doesn't answer in time or says it failed. */
function ask(method: string, done: string, failed: string, data: Record<string, unknown>, ms = 4000): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const reqId = crypto.randomUUID();
    const finish = (v: Record<string, unknown> | null) => {
      clearTimeout(timer);
      handlers.get(done)?.delete(ok);
      handlers.get(failed)?.delete(bad);
      resolve(v);
    };
    const ok: Handler = (d) => d.req_id === reqId && finish(d);
    const bad: Handler = (d) => d.req_id === reqId && finish(null);
    const timer = setTimeout(() => finish(null), ms);
    for (const [k, h] of [[done, ok], [failed, bad]] as const) {
      if (!handlers.has(k)) handlers.set(k, new Set());
      handlers.get(k)!.add(h);
    }
    if (!post(method, { req_id: reqId, ...data })) finish(null);
  });
}

/**
 * Telegram's secure storage on the phone (iOS Keychain, Android Keystore; Mini Apps 9.0). Elsewhere (Telegram Desktop,
 * the web client) it isn't offered, and nothing is remembered: the page never falls back to plainer storage.
 */
export const secureStorage = {
  available: () => !!launch && atLeast("9.0") && /^(ios|android|android_x)$/.test(launch.platform),
  async get(key: string): Promise<string | null> {
    if (!secureStorage.available()) return null;
    const r = await ask("web_app_secure_storage_get_key", "secure_storage_key_received", "secure_storage_failed", { key });
    return typeof r?.value === "string" ? r.value : null;
  },
  async set(key: string, value: string | null): Promise<boolean> {
    if (!secureStorage.available()) return false;
    return (await ask("web_app_secure_storage_save_key", "secure_storage_key_saved", "secure_storage_failed", { key, value })) !== null;
  }
};

export type InvoiceStatus = "paid" | "cancelled" | "failed" | "pending";
const INVOICE_LINK = /^https:\/\/t\.me\/(?:\$|invoice\/)([A-Za-z0-9_-]{1,128})$/;

/**
 * Opens Telegram's own payment sheet for an invoice link (Mini Apps 6.1) and resolves when it closes. "failed" also
 * when this Telegram app can't open it, or never answers (10 minutes).
 */
export function openInvoice(link: string): Promise<InvoiceStatus> {
  const slug = INVOICE_LINK.exec(link)?.[1];
  if (!slug || !launch || !atLeast("6.1")) return Promise.resolve("failed");
  return new Promise((resolve) => {
    const finish = (s: InvoiceStatus) => {
      clearTimeout(timer);
      handlers.get("invoice_closed")?.delete(h);
      resolve(s);
    };
    const h: Handler = (d) => {
      if (d.slug !== slug) return;
      finish(d.status === "paid" || d.status === "cancelled" || d.status === "pending" ? d.status : "failed");
    };
    const timer = setTimeout(() => finish("failed"), 10 * 60_000);
    if (!handlers.has("invoice_closed")) handlers.set("invoice_closed", new Set());
    handlers.get("invoice_closed")!.add(h);
    if (!post("web_app_open_invoice", { slug })) finish("failed");
  });
}
