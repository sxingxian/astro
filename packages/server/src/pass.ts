/**
 * The pass: a short-lived signed cookie that says who is signed in, so ordinary requests need no database call.
 * HMAC-SHA-256 over a JSON payload, bound to the session token (by its SHA-256), valid for five minutes. Sensitive
 * actions never rely on it: they re-check the session in the database.
 */

export const PASS_TTL_S = 300;
export const PASS_COOKIE = "astro.pass";

export interface Pass {
  uid: string;
  sid: string;
  /** SHA-256 of the session token, base64url: the pass only counts alongside that sign-in cookie. */
  th: string;
  reader: boolean;
  /** The person's timezone (their "today"); a change reaches the pass within five minutes. */
  tz: string;
  email: string;
  /** Email verified. */
  ev: boolean;
  /** Two-step on. */
  tf: boolean;
  /** The person's language; a change reaches the pass at once (the change re-signs it). */
  lc: "en" | "zh";
  /** Expiry, seconds since the epoch. */
  exp: number;
}

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const keys = new Map<string, Promise<CryptoKey>>();
function keyFor(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    keys.set(secret, k);
  }
  return k;
}

const tokenHash = async (token: string) => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token))));

/** `body.signature`: the payload as base64url JSON, HMAC-SHA-256 signed. */
async function seal(payload: object, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await keyFor(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** The payload of a genuine, unexpired pass bound to this session token; null otherwise. Fields are not yet checked. */
async function unseal(cookie: string | undefined, sessionToken: string | undefined, secret: string, now: number): Promise<Record<string, unknown> | null> {
  if (!cookie || !sessionToken) return null;
  const [body, sig, extra] = cookie.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const sigBytes = fromB64url(sig);
  if (!sigBytes) return null;
  if (!(await crypto.subtle.verify("HMAC", await keyFor(secret), sigBytes, enc.encode(body)))) return null;
  let p: unknown;
  try {
    const raw = fromB64url(body);
    if (!raw) return null;
    p = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
  if (!p || typeof p !== "object") return null;
  const r = p as Record<string, unknown>;
  if (typeof r.exp !== "number" || r.exp * 1000 <= now) return null;
  if (typeof r.th !== "string" || r.th !== (await tokenHash(sessionToken))) return null;
  return r;
}

/** A pass for this person, bound to their session token. */
export async function signPass(who: Omit<Pass, "th" | "exp">, sessionToken: string, secret: string, now = Date.now()): Promise<string> {
  const payload: Pass = { uid: who.uid, sid: who.sid, reader: who.reader, tz: who.tz, email: who.email, ev: who.ev, tf: who.tf, lc: who.lc, th: await tokenHash(sessionToken), exp: Math.floor(now / 1000) + PASS_TTL_S };
  return seal(payload, secret);
}

/** The pass if it is genuine, unexpired, well-formed and belongs to this session token; otherwise null. */
export async function readPass(cookie: string | undefined, sessionToken: string | undefined, secret: string, now = Date.now()): Promise<Pass | null> {
  const p = await unseal(cookie, sessionToken, secret, now);
  if (!p) return null;
  const ok =
    typeof p.uid === "string" && p.uid !== "" && typeof p.sid === "string" && p.sid !== "" && typeof p.reader === "boolean" && typeof p.tz === "string" && typeof p.email === "string" && typeof p.ev === "boolean" && typeof p.tf === "boolean" && (p.lc === "en" || p.lc === "zh");
  return ok ? (p as unknown as Pass) : null;
}

/** The admin portal's pass: same signing and five minutes, its own cookie, carrying the staff role. */
export const STAFF_PASS_COOKIE = "astro-admin.pass";

export interface StaffPass {
  uid: string;
  sid: string;
  th: string;
  role: "owner" | "admin" | "moderator";
  /** Two-step on (the portal requires it). */
  tf: boolean;
  exp: number;
}

const STAFF_ROLES: readonly unknown[] = ["owner", "admin", "moderator"];

/** A staff pass, bound to the portal session token. */
export async function signStaffPass(who: Omit<StaffPass, "th" | "exp">, sessionToken: string, secret: string, now = Date.now()): Promise<string> {
  const payload: StaffPass = { uid: who.uid, sid: who.sid, role: who.role, tf: who.tf, th: await tokenHash(sessionToken), exp: Math.floor(now / 1000) + PASS_TTL_S };
  return seal(payload, secret);
}

/** The staff pass if genuine, unexpired, well-formed and bound to this portal session token; otherwise null. */
export async function readStaffPass(cookie: string | undefined, sessionToken: string | undefined, secret: string, now = Date.now()): Promise<StaffPass | null> {
  const p = await unseal(cookie, sessionToken, secret, now);
  if (!p) return null;
  const ok = typeof p.uid === "string" && p.uid !== "" && typeof p.sid === "string" && p.sid !== "" && STAFF_ROLES.includes(p.role) && typeof p.tf === "boolean";
  return ok ? (p as unknown as StaffPass) : null;
}
