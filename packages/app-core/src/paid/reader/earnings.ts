import { rowsOf, sql, type AnyDb } from "@astro/db";
import { getSettings } from "@astro/server";

/** The first day of a moment's month in Singapore, where Astro's business runs. */
const MONTH = (at: Date) => sql`date_trunc('month', ${at.toISOString()}::timestamptz at time zone 'Asia/Singapore')::date`;

/**
 * What the reader earned for a delivered reading: `reader_share_percent` of the amount paid, rounded down, in the
 * reading's currency, in this month. Once per reading (a unique line per reading and kind). Nothing for a test-mode
 * reading, or when the reader is the owner (it's all the business's).
 */
export async function recordEarning(db: AnyDb, readingId: string, now: Date): Promise<void> {
  const { reader_share_percent: share } = await getSettings(db, ["reader_share_percent"] as const);
  await db.execute(sql`
    insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month, created_at)
    select r.id, r.reader_id, r.currency, floor(r.amount_minor * ${share}::int / 100.0)::int, 'earned', ${MONTH(now)}, ${now.toISOString()}::timestamptz
    from paid_reading r
    where r.id = ${readingId}::uuid and r.kind = 'reader' and r.stripe_mode = 'live' and r.reader_id is not null
      and not exists (select 1 from staff_role s where s.user_id = r.reader_id and s.role = 'owner' and s.revoked_at is null)
    on conflict (reading_id, kind) do nothing`);
}

/**
 * A refund takes the earning back: a negative line of the same amount, once. In the earning's own month while it
 * hasn't been paid out (that month nets to nothing); once paid out, in the first month still open (this month, and
 * never the paid month itself), so a payout total never changes after it's marked.
 */
export async function reverseEarning(db: AnyDb, readingId: string, now: Date): Promise<void> {
  await db.execute(sql`
    insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month, created_at)
    select e.reading_id, e.reader_id, e.currency, -e.amount_minor, 'reversed',
      case when e.payout_id is null then e.month else greatest(${MONTH(now)}, (e.month + interval '1 month')::date) end,
      ${now.toISOString()}::timestamptz
    from reader_earning e
    where e.reading_id = ${readingId}::uuid and e.kind = 'earned'
    on conflict (reading_id, kind) do nothing`);
}

export interface EarningLine {
  month: string;
  spread: "one" | "three" | null;
  currency: "sgd" | "usd";
  amount: number;
  kind: "earned" | "reversed";
  paid: boolean;
}
export interface PayoutLine {
  month: string;
  currency: "sgd" | "usd";
  total: number;
  note: string | null;
  paidAt: string;
}

/** A reader's own earnings and payouts for the last 12 months, newest first. Never the question or the person. */
export async function deskEarnings(db: AnyDb, readerId: string): Promise<{ lines: EarningLine[]; payouts: PayoutLine[] }> {
  const since = sql`(date_trunc('month', now() at time zone 'Asia/Singapore') - interval '11 months')::date`;
  const [lines, payouts] = await Promise.all([
    db.execute(sql`select e.month::text as month, r.spread, e.currency, e.amount_minor, e.kind, e.payout_id is not null as paid
      from reader_earning e left join paid_reading r on r.id = e.reading_id
      where e.reader_id = ${readerId} and e.month >= ${since} order by e.month desc, e.created_at desc limit 500`),
    db.execute(sql`select month::text as month, currency, total_minor, note, paid_at from reader_payout
      where reader_id = ${readerId} and month >= ${since} order by month desc, paid_at desc limit 100`)
  ]);
  return {
    lines: rowsOf<{ month: string; spread: "one" | "three" | null; currency: "sgd" | "usd"; amount_minor: number; kind: "earned" | "reversed"; paid: boolean }>(lines).map((l) => ({
      month: l.month,
      spread: l.spread,
      currency: l.currency,
      amount: Number(l.amount_minor),
      kind: l.kind,
      paid: Boolean(l.paid)
    })),
    payouts: rowsOf<{ month: string; currency: "sgd" | "usd"; total_minor: number; note: string | null; paid_at: string | Date }>(payouts).map((p) => ({
      month: p.month,
      currency: p.currency,
      total: Number(p.total_minor),
      note: p.note,
      paidAt: new Date(p.paid_at).toISOString()
    }))
  };
}
