import { APP_SESSION_HOURS, APP_SESSION_UPDATE_HOURS } from "@astro/app-core/auth-options";
import { rowsOf, sql, type AnyDb } from "@astro/db";
import { readSessionCookie } from "@astro/server/session-cookie";

/** The app's session token from its sign-in cookie (`astro.session_token`), if genuine. Never throws. */
export const sessionToken = (cookieHeader: string | null | undefined, secret: string, secure: boolean) => readSessionCookie(cookieHeader, secret, secure, "astro");

export interface SessionInfo {
  uid: string;
  sid: string;
  reader: boolean;
  timeZone: string;
  email: string;
  emailVerified: boolean;
  twoFactor: boolean;
  locale: "en" | "zh";
}

/**
 * The live app session for this token and its person, in one statement; null if expired, portal, disabled or
 * unknown. Like Better Auth's own session read, it pushes the expiry out to 30 days when it was last set more than
 * a day ago.
 */
export async function lookupSession(db: AnyDb, token: string): Promise<SessionInfo | null> {
  const keepFor = sql.raw(`interval '${APP_SESSION_HOURS} hours'`);
  const refreshWithin = sql.raw(`interval '${APP_SESSION_HOURS - APP_SESSION_UPDATE_HOURS} hours'`);
  const [row] = rowsOf<{ uid: string; sid: string; reader: boolean; time_zone: string | null; email: string; email_verified: boolean; two_factor_enabled: boolean | null; locale: string }>(
    await db.execute(sql`
      with refreshed as (
        update session set expires_at = now() + ${keepFor}, updated_at = now()
        where token = ${token} and surface = 'app' and expires_at > now() and expires_at < now() + ${refreshWithin}
        returning id, user_id
      ), current as (
        select id, user_id from refreshed
        union all
        select id, user_id from session
        where token = ${token} and surface = 'app' and expires_at > now() and not exists (select 1 from refreshed)
      )
      select u.id as uid, c.id as sid, u.time_zone, u.email, u.email_verified, u.two_factor_enabled, u.locale,
             exists(select 1 from reader_role r where r.user_id = u.id and r.revoked_at is null) as reader
      from current c join "user" u on u.id = c.user_id
      where u.disabled_at is null`)
  );
  return row
    ? { uid: row.uid, sid: row.sid, reader: Boolean(row.reader), timeZone: row.time_zone ?? "UTC", email: row.email, emailVerified: Boolean(row.email_verified), twoFactor: Boolean(row.two_factor_enabled), locale: row.locale === "zh" ? "zh" : "en" }
    : null;
}
