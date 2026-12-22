import { and, desc, eq, gte, isNotNull, isNull, schema, sql, type Db } from "@astro/db";
import { DATE_LAYERS, DEFAULT_DATE_POINTS, DEFAULT_PERSONAL_POINTS, PERSONAL_LAYERS, SOUND_DIGITS, readDatePoints, readPersonalPoints, type DatePoints, type PatternMethod, type PersonalPoints } from "@astro/numbers";
import { can, HttpError, type AuditEntry, type Role } from "@astro/server";

/**
 * Portal → Numbers (Part B3): the points per layer. One draft at a time; publishing freezes it as the next version,
 * and each person starts using it at their next local midnight (the app decides that, from `published_at`).
 */

type Staff = { id: string; role: Role; email: string };
type Audit = (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;

export interface Points {
  personal: PersonalPoints;
  date: DatePoints;
}

export interface VersionView extends Points {
  version: number;
  publishedAt: string | null;
  by: string | null;
}

export interface WeightsState {
  /** The newest published version (0 = the built-in defaults). */
  live: VersionView;
  draft: VersionView | null;
  history: VersionView[];
}

const w = schema.numbersWeights;
const allow = (staff: Staff) => {
  if (!can(staff.role, "numbers.edit")) throw new HttpError(403, "forbidden");
};
const DEFAULTS: VersionView = { version: 0, personal: DEFAULT_PERSONAL_POINTS, date: DEFAULT_DATE_POINTS, publishedAt: null, by: null };

/** Checks points sent by the browser. A bad value is a 400 naming it. */
export function readPoints(raw: { personal: unknown; date: unknown }): Points {
  try {
    return { personal: readPersonalPoints(raw.personal), date: readDatePoints(raw.date) };
  } catch (e) {
    throw new HttpError(400, "invalid_points", { message: e instanceof Error ? e.message : "" });
  }
}

export async function weightsState(db: Db, staff: Staff): Promise<WeightsState> {
  allow(staff);
  const rows = await db
    .select({ version: w.version, personal: w.personal, date: w.date, publishedAt: w.publishedAt, by: schema.user.email })
    .from(w)
    .leftJoin(schema.user, eq(schema.user.id, sql`coalesce(${w.publishedBy}, ${w.createdBy})`))
    .orderBy(desc(w.version))
    .limit(51);
  const views = rows.map((r) => ({ ...readPoints(r), version: r.version, publishedAt: r.publishedAt?.toISOString() ?? null, by: r.by }));
  const history = views.filter((v) => v.publishedAt);
  return { live: history[0] ?? DEFAULTS, draft: views.find((v) => !v.publishedAt) ?? null, history: history.slice(0, 50) };
}

/** One week of how the pattern methods landed, across everyone: counts only (no people, no numbers). */
export interface MethodWeek {
  week: string;
  method: PatternMethod;
  shown: number;
  yes: number;
  no: number;
}

/** The last 8 weeks of pattern method counts, newest first. */
export async function methodWeeks(db: Db, staff: Staff, today = new Date()): Promise<MethodWeek[]> {
  allow(staff);
  const mw = schema.numbersMethodWeek;
  const from = new Date(today.getTime() - 63 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.select({ week: mw.weekStart, method: mw.method, shown: mw.shown, yes: mw.yes, no: mw.no }).from(mw).where(gte(mw.weekStart, from)).orderBy(desc(mw.weekStart), mw.method);
  return rows as MethodWeek[];
}

/** Keeps the draft (creating it as the next version if there's none). No code needed: nothing changes for anyone yet. */
export async function saveDraft(db: Db, staff: Staff, points: Points, audit: Audit): Promise<void> {
  allow(staff);
  const values = { personal: points.personal, date: points.date, createdBy: staff.id, createdAt: new Date() };
  const [moved] = await db.update(w).set(values).where(isNull(w.publishedAt)).returning({ version: w.version });
  let version = moved?.version;
  if (!version) {
    const [row] = await db
      .insert(w)
      .values({ ...values, version: sql`(select coalesce(max(${w.version}), 0) + 1 from numbers_weights)` })
      .returning({ version: w.version });
    version = row!.version;
  }
  await audit({ action: "numbers.draft", entity: "numbers_weights", entityId: String(version), summary: { version } });
}

/** Changed points between two versions, for the audit log: "lifePath 3 → 2", "sound 4 −3 → −2". */
function changes(from: Points, to: Points): string[] {
  const out: string[] = [];
  for (const [set, layers] of [["personal", PERSONAL_LAYERS], ["date", DATE_LAYERS]] as const)
    for (const k of [...layers, ...SOUND_DIGITS.map((d) => `sound ${d}`)]) {
      const get = (p: Points) => (k.startsWith("sound ") ? p[set].sounds[k.slice(6) as (typeof SOUND_DIGITS)[number]] : (p[set] as Record<string, number>)[k]);
      if (get(from) !== get(to)) out.push(`${set} ${k} ${get(from)} → ${get(to)}`);
    }
  return out;
}

/** Freezes the draft as the next version (the route checks the authenticator code first). */
export async function publishDraft(db: Db, staff: Staff, now: Date, audit: Audit): Promise<number> {
  const state = await weightsState(db, staff);
  if (!state.draft) throw new HttpError(409, "no_draft");
  const diff = changes(state.live, state.draft);
  if (!diff.length) throw new HttpError(409, "no_changes");
  const [row] = await db.update(w).set({ publishedAt: now, publishedBy: staff.id }).where(and(eq(w.version, state.draft.version), isNull(w.publishedAt))).returning({ version: w.version });
  if (!row) throw new HttpError(409, "no_draft");
  await audit({ action: "numbers.publish", entity: "numbers_weights", entityId: String(row.version), summary: { version: row.version, changes: diff.join("; ").slice(0, 900) } });
  return row.version;
}

export async function discardDraft(db: Db, staff: Staff, audit: Audit): Promise<void> {
  allow(staff);
  const [row] = await db.delete(w).where(isNull(w.publishedAt)).returning({ version: w.version });
  if (row) await audit({ action: "numbers.discard", entity: "numbers_weights", entityId: String(row.version), summary: { version: row.version } });
}

/** Starts a draft from an earlier version (0: the built-in defaults). */
export async function copyToDraft(db: Db, staff: Staff, version: number, audit: Audit): Promise<void> {
  allow(staff);
  if (version === 0) return saveDraft(db, staff, DEFAULTS, audit);
  const [row] = await db.select({ personal: w.personal, date: w.date }).from(w).where(and(eq(w.version, version), isNotNull(w.publishedAt)));
  if (!row) throw new HttpError(404, "not_found");
  await saveDraft(db, staff, readPoints(row), audit);
}
