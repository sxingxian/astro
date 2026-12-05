import { formatDate } from "@astro/copy/dates";
import { rowsOf, sql, type Db } from "@astro/db";
import { can, HttpError, payoutMarkedEmail, type AuditEntry, type EmailT, type Mail, type Role } from "@astro/server";
import { money } from "./money";

type Staff = { id: string; role: Role; email: string };
export interface EarningsDeps {
  sendMail: (m: Mail) => Promise<void>;
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
  emailT?: EmailT;
}
const MONTH = /^\d{4}-\d{2}-01$/;
const allow = (staff: Staff) => {
  if (!can(staff.role, "earnings.pay")) throw new HttpError(403, "forbidden");
};

export interface MonthRow {
  readerId: string;
  name: string | null;
  email: string;
  currency: "sgd" | "usd";
  /** This month's earned lines and reversals (negative). */
  earned: number;
  reversed: number;
  /** Readings earned this month. */
  readings: number;
  /** Everything still unpaid up to and including this month (a month that came to less than nothing carries on). */
  toPay: number;
  payout: { total: number; note: string | null; paidAt: string } | null;
}

/** Each reader's month per currency (owner only). Amounts in minor units. */
export async function monthEarnings(db: Db, staff: Staff, month: string): Promise<MonthRow[]> {
  allow(staff);
  if (!MONTH.test(month)) throw new HttpError(400, "bad_month");
  const rows = rowsOf<{ reader_id: string; name: string | null; email: string; currency: "sgd" | "usd"; earned: number; reversed: number; readings: number; to_pay: number; total: number | null; note: string | null; paid_at: string | null }>(
    await db.execute(sql`
      select e.reader_id, p.display_name as name, u.email, e.currency,
        coalesce(sum(e.amount_minor) filter (where e.kind = 'earned' and e.month = ${month}::date), 0)::int as earned,
        coalesce(sum(e.amount_minor) filter (where e.kind = 'reversed' and e.month = ${month}::date), 0)::int as reversed,
        (count(*) filter (where e.kind = 'earned' and e.month = ${month}::date))::int as readings,
        coalesce(sum(e.amount_minor) filter (where e.payout_id is null and e.month <= ${month}::date), 0)::int as to_pay,
        po.total_minor as total, po.note, po.paid_at
      from reader_earning e
      join "user" u on u.id = e.reader_id
      left join reader_profile p on p.user_id = e.reader_id
      left join reader_payout po on po.reader_id = e.reader_id and po.currency = e.currency and po.month = ${month}::date
      where e.month <= ${month}::date
      group by e.reader_id, p.display_name, u.email, e.currency, po.total_minor, po.note, po.paid_at
      having coalesce(sum(e.amount_minor) filter (where e.month = ${month}::date), 0) <> 0 or coalesce(sum(e.amount_minor) filter (where e.payout_id is null), 0) <> 0 or po.total_minor is not null
      order by coalesce(p.display_name, u.email), e.currency`)
  );
  return rows.map((r) => ({
    readerId: r.reader_id,
    name: r.name,
    email: r.email,
    currency: r.currency,
    earned: Number(r.earned),
    reversed: Number(r.reversed),
    readings: Number(r.readings),
    toPay: Number(r.to_pay),
    payout: r.total !== null ? { total: Number(r.total), note: r.note, paidAt: new Date(r.paid_at!).toISOString() } : null
  }));
}

/**
 * The owner paid a reader outside Astro (the route checks the code): records one payout per currency for the
 * month, linking every unpaid line up to it, in one statement each, so a line is never paid twice. A currency that
 * comes to nothing or less is left to carry on. Emails the reader; audited.
 */
export async function markPaid(db: Db, deps: EarningsDeps, staff: Staff, readerId: string, month: string, note: string): Promise<void> {
  allow(staff);
  if (!MONTH.test(month)) throw new HttpError(400, "bad_month");
  const paid: { currency: string; total: number }[] = [];
  for (const currency of ["sgd", "usd"] as const) {
    const [row] = rowsOf<{ total_minor: number }>(
      await db.execute(sql`
        with l as (
          select id, amount_minor from reader_earning
          where reader_id = ${readerId} and currency = ${currency} and month <= ${month}::date and payout_id is null
          for update
        ), p as (
          insert into reader_payout (reader_id, currency, month, total_minor, note, paid_by)
          select ${readerId}, ${currency}, ${month}::date, sum(amount_minor), ${note.trim() || null}, ${staff.id} from l
          having sum(amount_minor) > 0
          on conflict (reader_id, currency, month) do nothing
          returning id, total_minor
        ), u as (
          update reader_earning set payout_id = p.id from p where reader_earning.id in (select id from l) returning reader_earning.id
        )
        select p.total_minor, (select count(*) from u) as lines from p`)
    );
    if (row) paid.push({ currency, total: Number(row.total_minor) });
  }
  if (!paid.length) throw new HttpError(409, "nothing_to_pay");
  for (const p of paid) await deps.audit({ action: "payout.mark", entity: "user", entityId: readerId, summary: { readerId, month, currency: p.currency, total: p.total } });
  const [reader] = rowsOf<{ email: string }>(await db.execute(sql`select email from "user" where id = ${readerId}`));
  if (reader)
    await deps
      .sendMail(payoutMarkedEmail(reader.email, formatDate(`${month}T00:00:00Z`).slice(3), paid.map((p) => money(p.currency, p.total)).join(", "), deps.emailT))
      .catch(() => console.error("astro-admin: payout email not sent"));
}
