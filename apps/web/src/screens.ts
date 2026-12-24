import { localDay } from "@astro/draw";

/**
 * What each screen loads, worked out from its address. Used to read a screen's data before moving to it. The data
 * addresses match what each screen asks for (test/screens.test.ts); if one ever drifts, moving there just shows the
 * placeholder instead.
 */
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

/** Who is looking, as far as it changes what a screen asks for. */
export interface Visitor {
  signedIn: boolean;
  locale: string;
  timeZone: string;
}

/** Everything a screen shows on opening: its own data, and its sections'. */
export function screenData(to: string, who: Visitor): string[] {
  const { pathname: p, searchParams: q } = new URL(to, "https://app.invalid");
  // Back from Stripe: the same question, asked of Stripe directly (see DailyInsight and Numbers).
  const back = q.get("pass") === "back" ? "?back=1" : "";
  const person = q.get("person");
  if (p === "/today" && !who.signedIn) return [`/api/today?tz=${enc(who.timeZone)}`];
  if (p === "/promise") return [`/api/promise?locale=${who.locale}`];
  if (/^\/(ask|numbers|chart)(\/|$)/.test(p) && !who.signedIn) return []; // guests get a page with no data
  if (p === "/ask") return ["/api/ask/options", "/api/ask/options?kind=reader"];
  if (p === "/numbers") return ["/api/numbers/me", `/api/pass${back}`];
  if (p === "/numbers/history") return ["/api/numbers/history"];
  if (p === "/numbers/date") return [`/api/numbers/date/${localDay(new Date(), who.timeZone)}`];
  if (p === "/chart") return ["/api/ziwei/me", "/api/ziwei/ask", "/api/ziwei/readings", "/api/ziwei/people", `/api/ziwei/pass${back}`];
  if (p === "/chart/ask") return ["/api/ziwei/ask", "/api/ziwei/me", ...(person ? ["/api/ziwei/people"] : [])];
  if (p === "/chart/year") return person ? ["/api/ziwei/people"] : ["/api/ziwei/me", "/api/ziwei/ask"];
  if (p === "/chart/people/new") return ["/api/ziwei/people"];
  if (p.startsWith("/chart/people/")) return ["/api/ziwei/people", "/api/ziwei/me", "/api/ziwei/ask"];
  if (p === "/own/new") return ["/api/own/options", "/api/log-deck"];
  if (p === "/desk") return ["/api/desk", "/api/desk/reviews"];
  if (p === "/desk/log/new") return ["/api/log-deck"];
  const one = mainData(p, q);
  return one ? [one] : [];
}

/** What a screen asks for next, once one answer is in: a pass decides which of the day's pages shows. */
export function nextData(path: string, data: unknown): string | null {
  const active = Boolean((data as { active?: unknown } | null)?.active);
  if (/^\/api\/pass(\?|$)/.test(path)) return active ? "/api/numbers/today/full" : "/api/numbers/today";
  if (/^\/api\/ziwei\/pass(\?|$)/.test(path)) return active ? "/api/ziwei/day" : null;
  return null;
}

function mainData(p: string, q: URLSearchParams): string | null {
  if (p === "/today") return "/api/today";
  if (p === "/account") return "/api/account";
  if (p === "/desk" || p === "/desk/profile") return "/api/desk";
  if (p === "/desk/earnings") return "/api/desk/earnings";
  const desk = /^\/desk\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/pick)?$/.exec(p);
  if (desk) return `/api/desk/${desk[1]}`;
  if (p === "/invite") return "/api/invite";
  if (p === "/offer") return "/api/offer";
  const ask = /^\/ask\/([^/]+)(\/pick)?$/.exec(p);
  if (ask) {
    const id = seg(ask[1]!);
    return id ? `/api/ask/${id}` : null;
  }
  const own = new RegExp("^/own/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(/ask)?$").exec(p);
  if (own) return `/api/own/${own[1]}`;
  const season = new RegExp("^/season/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(/ask)?$").exec(p);
  if (season) return `/api/season/${season[1]}`;
  if (p === "/terms" || p === "/privacy") return `/api/legal${p}`;
  if (p === "/reader-guidelines") return "/api/legal/guidelines";
  if (p === "/journal") return journalData(q);
  const zw = new RegExp("^/(chart/reading|journal/ziwei)/([^/]+)$").exec(p);
  if (zw) return `/api/ziwei/${zw[1] === "chart/reading" ? "reading" : "entry"}/${zw[2]}`;
  const guide = /^\/guidance\/([^/]+)$/.exec(p);
  if (guide) return `/api/draw/${guide[1]}`;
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
