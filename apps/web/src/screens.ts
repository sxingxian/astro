/**
 * What each screen loads, worked out from its address. Used to read a screen's data before moving to it, and to
 * shape its placeholder. The data addresses match what each screen asks for (test/screens.test.ts); if one ever
 * drifts, moving there just shows the placeholder instead.
 */
export type Skeleton = "cards" | "list" | "reading" | "form" | "text";

const enc = encodeURIComponent;
const seg = (s: string) => {
  try {
    return enc(decodeURIComponent(s));
  } catch {
    return null;
  }
};

/** The Journal's month: this one ("now", wherever the person is) unless the address names another. */
export function journalData(q: URLSearchParams): string {
  const f = q.get("filter") ?? "";
  const month = q.get("month") ?? "";
  return `/api/journal?${new URLSearchParams({ filter: ["one", "three", "oracle", "paid", "own", "ziwei"].includes(f) ? f : "all", month: /^\d{4}-\d{2}$/.test(month) ? month : "now" })}`;
}

export function dataPath(to: string): string | null {
  const u = new URL(to, "https://app.invalid");
  const p = u.pathname;
  const q = u.searchParams;
  if (p === "/today") return "/api/today";
  if (p === "/account") return "/api/account";
  if (p === "/desk" || p === "/desk/profile") return "/api/desk";
  if (p === "/desk/earnings") return "/api/desk/earnings";
  const desk = /^\/desk\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/pick)?$/.exec(p);
  if (desk) return `/api/desk/${desk[1]}`;
  if (p === "/invite") return "/api/invite";
  if (p === "/offer") return "/api/offer";
  if (p === "/ask") return "/api/ask/options";
  const ask = /^\/ask\/([^/]+)(\/pick)?$/.exec(p);
  if (ask) {
    const id = seg(ask[1]!);
    return id ? `/api/ask/${id}` : null;
  }
  const own = new RegExp("^/own/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(/ask)?$").exec(p);
  if (own) return `/api/own/${own[1]}`;
  const season = new RegExp("^/season/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(/ask)?$").exec(p);
  if (season) return `/api/season/${season[1]}`;
  if (p === "/promise") return "/api/promise";
  if (p === "/terms" || p === "/privacy") return `/api/legal${p}`;
  if (p === "/reader-guidelines") return "/api/legal/guidelines";
  if (p === "/journal") return journalData(q);
  if (p === "/journal/patterns") {
    const r = q.get("range");
    return `/api/patterns?range=${r === "90d" || r === "all" ? r : "30d"}`;
  }
  if (p === "/desk/log") {
    const after = q.get("after");
    return `/api/reader/log${after ? `?after=${enc(after)}` : ""}`;
  }
  const m = /^\/(reading|check-in|desk\/log)\/([^/]+)(\/verify)?$/.exec(p);
  if (!m || (m[1] === "desk/log" && m[2] === "new") || (m[3] && m[1] !== "reading")) return null;
  const id = seg(m[2]!);
  if (!id) return null;
  return m[1] === "reading" ? `/api/reading/${id}` : m[1] === "check-in" ? `/api/check-in/${id}` : `/api/reader/log/${id}`;
}

export function skeletonFor(pathname: string): Skeleton {
  if (pathname === "/journal" || pathname === "/desk/log" || pathname === "/desk/earnings") return "list";
  if (/^\/desk\/[0-9a-f-]{36}$/.test(pathname)) return "reading";
  if (pathname === "/desk/profile") return "form";
  if (/^\/ask\/[^/]+$/.test(pathname) || /^\/(own|season)\/[0-9a-f-]{36}$/.test(pathname)) return "reading";
  if (pathname === "/own/new" || /^\/(own|season)\/[0-9a-f-]{36}\/ask$/.test(pathname)) return "form";
  if (pathname === "/ask") return "form";
  if (pathname.startsWith("/reading/")) return "reading";
  if (pathname === "/account" || pathname.startsWith("/check-in/") || pathname.startsWith("/desk/log/") || pathname === "/invite" || pathname === "/offer") return "form";
  if (pathname === "/terms" || pathname === "/privacy" || pathname === "/reader-guidelines" || pathname === "/promise" || pathname === "/how-we-read") return "text";
  return "cards";
}
