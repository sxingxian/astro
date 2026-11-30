import { eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { HttpError, noContact, ownerProfileWaitingEmail } from "@astro/server";
import { readerStatus } from "../../readers";
import { ContactDetailsError } from "./reply";
import { setTaking, type Notify } from "./desk";

export interface DeskProfile {
  displayName: string | null;
  bio: string;
  focus: string[];
  approved: boolean;
  /** A change waiting for the owner's approval, if any. */
  pending: { displayName: string | null; bio: string | null; focus: string[] | null } | null;
}
export interface DeskSwitches {
  takingRequests: boolean;
  checkDefault: boolean;
  checkLocked: boolean;
}

/** A reader who accepted the current guidelines (a profile can be written before it's approved). */
async function reader(db: AnyDb, readerId: string): Promise<void> {
  const s = await readerStatus(db, readerId);
  if (!s.reader || !s.accepted) throw new HttpError(404, "not_found");
}

export async function deskProfile(db: AnyDb, readerId: string): Promise<{ profile: DeskProfile | null; switches: DeskSwitches }> {
  const [p] = await db.select().from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  if (!p) return { profile: null, switches: { takingRequests: false, checkDefault: true, checkLocked: true } };
  const pending = p.pendingDisplayName !== null || p.pendingBio !== null || p.pendingFocus !== null;
  return {
    profile: {
      displayName: p.displayName,
      bio: p.bio ?? "",
      focus: p.focus ?? [],
      approved: p.approvedAt !== null,
      pending: pending ? { displayName: p.pendingDisplayName, bio: p.pendingBio, focus: p.pendingFocus } : null
    },
    switches: { takingRequests: p.takingRequests, checkDefault: p.checkDefault, checkLocked: p.checkLocked }
  };
}

/**
 * A reader writes or changes their profile. It waits as pending until the owner approves it (people see only the
 * approved one), and the owner is emailed. No contact details in the name or bio.
 */
export async function saveProfile(db: AnyDb, notify: Notify, readerId: string, input: { displayName: string; bio: string; focus: string[] }, now: Date): Promise<void> {
  await reader(db, readerId);
  const displayName = input.displayName.trim();
  const bio = input.bio.trim();
  if (!noContact(displayName)) throw new ContactDetailsError("displayName");
  if (!noContact(bio)) throw new ContactDetailsError("bio");
  const focus = [...new Set(input.focus)].filter((f) => (schema.READER_FOCUS as readonly string[]).includes(f)).slice(0, 3);
  const pending = { pendingDisplayName: displayName, pendingBio: bio, pendingFocus: focus, updatedAt: now };
  await db.insert(schema.readerProfile).values({ userId: readerId, ...pending }).onConflictDoUpdate({ target: schema.readerProfile.userId, set: pending });
  const [owner] = rowsOf<{ email: string }>(await db.execute(sql`select u.email from "user" u join staff_role s on s.user_id = u.id where s.role = 'owner' and s.revoked_at is null limit 1`));
  if (owner) await notify.mail(ownerProfileWaitingEmail(owner.email, displayName)).catch(() => console.error("astro-api: profile email not sent"));
}

/** "Taking requests" and the default for "Check with AI". Taking requests needs an approved profile. */
export async function setSwitches(db: AnyDb, readerId: string, input: { takingRequests: boolean; checkDefault: boolean }, now: Date): Promise<void> {
  await reader(db, readerId);
  const [p] = await db.select({ approvedAt: schema.readerProfile.approvedAt, taking: schema.readerProfile.takingRequests }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  if (!p) throw new HttpError(409, "no_profile");
  if (input.takingRequests && !p.approvedAt) throw new HttpError(409, "not_approved");
  await db.update(schema.readerProfile).set({ checkDefault: input.checkDefault, updatedAt: now }).where(eq(schema.readerProfile.userId, readerId));
  if (input.takingRequests !== p.taking && p.approvedAt) await setTaking(db, readerId, input.takingRequests, now);
  else if (!input.takingRequests && p.taking) await db.update(schema.readerProfile).set({ takingRequests: false }).where(eq(schema.readerProfile.userId, readerId));
}

/** What the reader has earned this month (Singapore time), per currency, after any reversals. */
export async function monthTotal(db: AnyDb, readerId: string, now: Date): Promise<{ currency: string; amount: number }[]> {
  const rows = rowsOf<{ currency: string; amount: number }>(
    await db.execute(sql`select currency, sum(amount_minor)::int as amount from reader_earning
      where reader_id = ${readerId} and month = date_trunc('month', ${now.toISOString()}::timestamptz at time zone 'Asia/Singapore')::date
      group by currency order by currency`)
  );
  return rows.map((r) => ({ currency: r.currency, amount: Number(r.amount) }));
}
