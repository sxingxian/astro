import { rowsOf, sql, type AnyDb } from "@astro/db";
import type { Role } from "@astro/server/roles";
import { readStaffPass, signStaffPass, STAFF_PASS_COOKIE, PASS_TTL_S } from "@astro/server/pass";
import { readSessionCookie } from "@astro/server/session-cookie";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { isSecure, type AppEnv, type Env } from "./env";

export interface Staff {
  uid: string;
  sid: string;
  role: Extract<Role, "owner" | "admin" | "moderator">;
  /** Two-step on: the portal requires it before anything else. */
  twoFactor: boolean;
}

/**
 * The live portal session for this token, in one statement: a session made on the portal (never the app's), not
 * expired, a person who isn't disabled, with an active portal role. Null otherwise. Portal sessions last 8 hours
 * and are never extended, so this only reads.
 */
export async function lookupStaff(db: AnyDb, token: string): Promise<Staff | null> {
  const [row] = rowsOf<{ uid: string; sid: string; role: Staff["role"]; two_factor_enabled: boolean | null }>(
    await db.execute(sql`
      select u.id as uid, s.id as sid, r.role, u.two_factor_enabled
      from session s
      join "user" u on u.id = s.user_id
      join staff_role r on r.user_id = u.id and r.revoked_at is null
      where s.token = ${token} and s.surface = 'admin' and s.expires_at > now() and u.disabled_at is null
        and r.role in ('owner', 'admin', 'moderator')
      limit 1`)
  );
  return row ? { uid: row.uid, sid: row.sid, role: row.role, twoFactor: Boolean(row.two_factor_enabled) } : null;
}

type C = Context<AppEnv>;

const passOptions = (env: Env) => ({ path: "/admin/api", secure: isSecure(env), httpOnly: true, sameSite: "Strict" as const });

/**
 * Who is signed in to the portal: from the five-minute staff pass when it is genuine, current and bound to this
 * sign-in cookie, otherwise from Neon (and a fresh pass). Reads only: every write must use `whoFresh`.
 */
export async function who(c: C): Promise<Staff | null> {
  const env = c.get("env");
  const token = await readSessionCookie(c.req.header("cookie"), env.BETTER_AUTH_SECRET, isSecure(env), "astro-admin");
  if (!token) return null;
  const pass = await readStaffPass(getCookie(c, STAFF_PASS_COOKIE), token, env.PASS_SECRET, c.get("now")());
  if (pass) {
    c.header("x-astro-pass", "hit");
    return { uid: pass.uid, sid: pass.sid, role: pass.role, twoFactor: pass.tf };
  }
  return whoFresh(c, token);
}

/** Who is signed in, always checked in Neon; also refreshes the pass (or clears it when signed out). */
export async function whoFresh(c: C, known?: string): Promise<Staff | null> {
  const env = c.get("env");
  const token = known ?? (await readSessionCookie(c.req.header("cookie"), env.BETTER_AUTH_SECRET, isSecure(env), "astro-admin"));
  const s = token ? await lookupStaff(c.get("db")(), token) : null;
  if (!s || !token) {
    deleteCookie(c, STAFF_PASS_COOKIE, passOptions(env));
    return null;
  }
  const fresh = await signStaffPass({ uid: s.uid, sid: s.sid, role: s.role, tf: s.twoFactor }, token, env.PASS_SECRET, c.get("now")());
  setCookie(c, STAFF_PASS_COOKIE, fresh, { ...passOptions(env), maxAge: PASS_TTL_S });
  c.header("x-astro-pass", "refresh");
  return s;
}
