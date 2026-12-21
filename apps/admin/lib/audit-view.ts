import { AUDIT_ACTIONS, type AuditFilter, type AuditRow } from "@astro/server";
import { AUDIT_GROUPS, type AuditGroup } from "./audit-groups";
import { money } from "./money";

const PRODUCT: Record<string, string> = { ai_reading: "AI reading", reader_reading: "Reader reading", challenge: "Challenge", daily_pass: "Daily pass", ziwei_ai: "Zi Wei AI reading", ziwei_reader: "Zi Wei reader reading" };
const VARIANT: Record<string, string> = { one: "One card", three: "Three pairs", d14: "14 days", d30: "30 days", decade: "Decade", year: "This year", question: "A question", chart: "Whole chart", pair: "Together (two charts)" };

export { AUDIT_GROUPS, type AuditGroup };

export const SETTING_LABEL: Record<string, string> = {
  reversal_rate: "Reversal rate",
  guest_daily_cap: "Guest draws per day",
  maintenance_mode: "Maintenance mode",
  season_lny: "Lunar New Year spread",
  season_mid_autumn: "Mid-Autumn spread",
  season_new_year: "New Year's Eve spread",
  season_birthday: "Birthday spread",
  telegram_partner_on: "Telegram readings",
  stripe_mode: "Stripe mode",
  contact_email: "Support email",
  social_links: "Social links",
  disclaimer_note: "Reading disclaimer",
  ai_daily_cap_usd: "AI daily spending limit",
  ai_per_person_per_day: "AI readings per person per day",
  ai_max_tokens: "Longest AI reading (tokens)",
  ai_temperature: "AI creativity",
  ai_timeout_seconds: "Move to the next AI service after (s)",
  reader_accept_hours: "Hours a reader has to accept",
  reader_hold_hours: "Hours a reader may hold a request",
  reader_deadline_hours: "Hours until a reading is due",
  follow_up_days: "Days to ask a follow-up",
  reader_share_percent: "Reader's share (%)",
  reader_per_person_per_day: "Reader readings per person per day",
  ziwei_reader_on_sale: "Zi Wei reader readings on sale",
  ziwei_ai_on_sale: "Zi Wei AI readings on sale",
  daily_pass_on_sale: "Daily pass on sale",
  ziwei_reader_deadline_hours: "Hours until a Zi Wei reading is due",
  business_name: "Business name",
  business_uen: "UEN",
  business_address: "Business address",
  dpo_name: "Data protection officer",
  dpo_email: "Data protection email"
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export interface AuditQuery {
  actor?: string;
  group?: AuditGroup;
  from?: string;
  to?: string;
}

/** Reads the filters from the address bar, dropping anything malformed. Dates are whole UTC days. */
export function parseAuditQuery(params: Record<string, string | string[] | undefined>): { query: AuditQuery; filter: AuditFilter } {
  const actor = one(params.actor);
  const group = one(params.group);
  const from = one(params.from);
  const to = one(params.to);
  const cursor = Number(one(params.cursor));
  const query: AuditQuery = {
    actor: actor && actor.length <= 64 ? actor : undefined,
    group: group && group in AUDIT_GROUPS ? (group as AuditGroup) : undefined,
    from: from && DAY.test(from) ? from : undefined,
    to: to && DAY.test(to) ? to : undefined
  };
  const filter: AuditFilter = {
    actorId: query.actor,
    actions: query.group ? Object.keys(AUDIT_ACTIONS).filter((a) => AUDIT_GROUPS[query.group!].prefixes.some((p) => a.startsWith(p))) : undefined,
    from: query.from ? new Date(`${query.from}T00:00:00Z`) : undefined,
    to: query.to ? new Date(new Date(`${query.to}T00:00:00Z`).getTime() + 86_400_000) : undefined,
    cursor: Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined
  };
  return { query, filter };
}

export function queryString(q: AuditQuery, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...q, ...extra })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", moderator: "Moderator", reader: "Reader" };
const role = (r: unknown) => ROLE[String(r)] ?? String(r ?? "");
const offered = (s: Record<string, unknown>) => [s.portalRole ? role(s.portalRole) : null, s.reader ? "Reader" : null].filter(Boolean).join(" + ");
const day = (iso: unknown) => new Date(String(iso)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "What" and "Details" for one entry, in plain words. Unknown actions fall back to their code. */
export function describe(e: Pick<AuditRow, "action" | "summary">): { what: string; details: string } {
  const s = e.summary;
  switch (e.action) {
    case "auth.sign_in":
      return { what: "Signed in", details: [s.method === "authenticator" ? "Authenticator code" : s.method === "backup code" ? "Backup code" : "Password", s.country].filter(Boolean).join(" · ") };
    case "team.invite":
      return { what: "Invited someone", details: `${role(s.role)} · ${s.email} · expires ${day(s.expiresAt)}` };
    case "team.revoke":
      return { what: "Cancelled an invite", details: `${role(s.role)} · ${s.email}` };
    case "team.role":
      return { what: "Changed a role", details: `${s.email} · ${role(s.from)} → ${role(s.to)}` };
    case "team.remove":
      return { what: "Removed from the team", details: `${s.email} · was ${role(s.role)}` };
    case "team.accept":
      return { what: "Joined the team", details: role(s.role) };
    case "reader.offer":
      return { what: "Offered a role", details: `${offered(s)} · ${s.email} · expires ${day(s.expiresAt)}` };
    case "reader.revoke_offer":
      return { what: "Withdrew an offer", details: `${offered(s)} · ${s.email}${s.replacedBy ? " · replaced by a new offer" : ""}` };
    case "reader.add":
      return { what: "Added the reader role", details: String(s.email) };
    case "reader.remove":
      return { what: "Removed the reader role", details: String(s.email) };
    case "reader.accept":
      return { what: "Accepted a role", details: offered(s) };
    case "reader.log_export":
      return { what: "A reader downloaded their log", details: `${s.rows} entries` };
    case "user.find":
      return { what: "Looked up an account", details: `${s.email}${s.found ? "" : " · no match"}` };
    case "user.disable":
      return { what: "Disabled an account", details: String(s.email) };
    case "user.enable":
      return { what: "Enabled an account", details: String(s.email) };
    case "user.reset_2fa":
      return { what: "Reset 2-step sign-in", details: String(s.email) };
    case "pricing.change":
      return { what: "Changed a price", details: `${PRODUCT[String(s.product)] ?? "AI reading"} · ${VARIANT[String(s.spread)] ?? s.spread}${s.mode ? ` · ${s.mode === "live" ? "Live" : "Test"}` : ""} · ${s.from ? money(String(s.currency), Number(s.from)) : "not set"} → ${money(String(s.currency), Number(s.to))}` };
    case "order.refund":
      return { what: "Refunded an order", details: `${money(String(s.currency), Number(s.amount))} · ${s.reason}` };
    case "order.assign":
      return { what: "Assigned a reading to a reader", details: `Reading ${String(s.readingId).slice(0, 8)}` };
    case "reader.approve":
      return { what: s.decision === "approve" ? "Approved a reader profile" : "Declined a reader profile change", details: "" };
    case "reader.ziwei_approve":
      return { what: "Approved a reader for Zi Wei Dou Shu", details: "" };
    case "reader.ziwei_remove":
      return { what: "Removed a reader's Zi Wei Dou Shu approval", details: "" };
    case "numbers.draft":
      return { what: "Saved a Numbers points draft", details: `Version ${s.version}` };
    case "numbers.publish":
      return { what: "Published Numbers points", details: `Version ${s.version} · ${s.changes}` };
    case "numbers.discard":
      return { what: "Discarded a Numbers points draft", details: `Version ${s.version}` };
    case "reader.lock":
      return { what: s.locked ? "Required checks for a reader" : "Let a reader choose checks", details: "" };
    case "payout.mark":
      return { what: "Marked a payout as paid", details: `${s.month} · ${money(String(s.currency), Number(s.total))}` };
    case "settings.change":
      return { what: "Changed a setting", details: `${SETTING_LABEL[String(s.setting)] ?? s.setting} → ${s.value}` };
    case "ai.service_add":
      return { what: "Added an AI service", details: `${s.name} · ${s.company} · ${s.model}` };
    case "ai.service_update":
      return { what: "Changed an AI service", details: `${s.name} · ${s.company} · ${s.model}${s.enabled === false ? " · turned off" : ""}` };
    case "ai.service_delete":
      return { what: "Deleted an AI service", details: `${s.name} · ${s.company} · ${s.model}${s.spots ? ` · emptied ${s.spots}` : ""} · owner emailed` };
    case "ai.key_change":
      return { what: "Replaced an AI key", details: `${s.provider} · key ending ${s.last4} · owner emailed` };
    case "ai.test":
      return { what: "Tested an AI connection", details: s.ok ? `Passed in ${(Number(s.ms) / 1000).toFixed(1)} s` : `Failed · ${s.failure}` };
    case "ai.roles":
      return { what: "Changed AI roles", details: `${s.companies} companies${s.warning ? " · fragile" : ""}` };
    case "audit.export":
      return { what: "Downloaded the audit log", details: `${s.rows} entries` };
    case "text.publish":
      return { what: "Published text", details: `${s.kind} · version ${s.version} · ${s.changes} changes` };
    case "text.restore":
      return { what: "Restored text", details: `${s.kind} · version ${s.from} published again as ${s.version}` };
    case "text.preview":
      return { what: "Made a 30-minute preview", details: String(s.kind) };
    default:
      return { what: e.action, details: "" };
  }
}

export const who = (e: Pick<AuditRow, "actorId" | "actorEmail" | "actorRole">, meId: string) =>
  `${e.actorId === meId ? "You" : (e.actorEmail ?? "Deleted account")}${e.actorRole ? ` · ${role(e.actorRole)}` : ""}`;
