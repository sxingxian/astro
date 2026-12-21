import { catalogue, fill, type EmailKey, type Locale } from "@astro/copy";
import type { Mail } from "./mail";
import { formatDate } from "@astro/copy/dates";

/** Email wording lookup. The app passes its published wording; without one, the catalogue defaults are used. */
export type EmailT = ((key: EmailKey, values?: Readonly<Record<string, string>>) => string) & { readonly locale?: Locale };
export const defaultEmailT: EmailT = (key, values) => fill(catalogue[key].default, values ?? {});

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Plain, brand-styled HTML with no images or tracking. */
function layout(t: EmailT, title: string, paragraphs: string[], action?: { label: string; url: string }): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px;font:16px/1.6 Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#E6ECF5">${escape(p)}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escape(action.url)}" style="display:inline-block;padding:14px 24px;border-radius:12px;background:#8CB2FF;color:#06080F;font:600 16px Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;text-decoration:none">${escape(action.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#06080F;padding:32px 16px"><div style="max-width:480px;margin:0 auto"><p style="margin:0 0 24px;font:600 22px Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;letter-spacing:-0.03em;color:#E6ECF5">astro</p><h1 style="margin:0 0 16px;font:600 26px Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;letter-spacing:-0.02em;color:#E6ECF5">${escape(title)}</h1>${body}${button}<p style="margin:32px 0 0;font:13px/1.5 Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#7E8BA3">${escape(t("email.footer"))}</p></div></body></html>`;
}

function message(t: EmailT, to: string, kind: "verify" | "reset" | "registered", url: string): Mail {
  const title = t(`email.${kind}.title`);
  const lines = [t(`email.${kind}.line1`), t(`email.${kind}.line2`)];
  return { to, subject: t(`email.${kind}.subject`), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t(`email.${kind}.button`), url }) };
}

export const verifyEmail = (to: string, url: string, t: EmailT = defaultEmailT): Mail => message(t, to, "verify", url);
export const resetPassword = (to: string, url: string, t: EmailT = defaultEmailT): Mail => message(t, to, "reset", url);
export const alreadyRegistered = (to: string, signInUrl: string, t: EmailT = defaultEmailT): Mail => message(t, to, "registered", signInUrl);

const ROLE_WORDS: Record<string, EmailKey> = {
  admin: "email.invite.role_admin",
  moderator: "email.invite.role_moderator",
  reader: "email.invite.role_reader"
};

const formatDay = (d: Date, t: EmailT) => formatDate(d, "UTC", t.locale ?? "en"); // "01 Jan 2016", or "2016年1月1日"

/** An invitation to join Astro's team. The link opens the app, where the person signs in and sets up 2-step sign-in. */
export function inviteEmail(to: string, role: string, url: string, expiresAt: Date, t: EmailT = defaultEmailT): Mail {
  const words = ROLE_WORDS[role];
  const title = t("email.invite.title", { role: words ? t(words) : role });
  const lines = [t("email.invite.line1"), t("email.invite.line2", { date: formatDay(expiresAt, t) })];
  return { to, subject: t("email.invite.subject"), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t("email.invite.button"), url }) };
}

/** Offers an existing account a role: the reader role, a portal role, or both. The link opens the app's /offer page. */
export function roleOfferEmail(to: string, roles: { reader: boolean; portalRole: "admin" | "moderator" | null }, url: string, expiresAt: Date, t: EmailT = defaultEmailT): Mail {
  const words = [roles.portalRole ? t(`email.offer.role_${roles.portalRole}`) : null, roles.reader ? t("email.offer.role_reader") : null].filter((w): w is string => Boolean(w));
  const title = t("email.offer.title", { roles: words.join(` ${t("email.offer.and")} `) });
  const lines = [t("email.offer.line1"), t("email.offer.line2", { date: formatDay(expiresAt, t) })];
  return { to, subject: t("email.offer.subject"), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t("email.offer.button"), url }) };
}

/** Tells the owner an AI service key changed. Never includes the key. */
export function aiKeyChangedEmail(to: string, details: { service: string; last4: string; by: string; at: Date }, t: EmailT = defaultEmailT): Mail {
  const title = t("email.ai_key.title");
  const lines = [t("email.ai_key.line1", { service: details.service, by: details.by, date: formatDay(details.at, t), last4: details.last4 }), t("email.ai_key.line2")];
  return { to, subject: t("email.ai_key.subject"), text: `${title}\n\n${lines.join("\n")}\n`, html: layout(t, title, lines) };
}

/** Tells the owner an AI service and its key were deleted in the portal. */
export function aiServiceDeletedEmail(to: string, details: { service: string; by: string; at: Date }, t: EmailT = defaultEmailT): Mail {
  const title = t("email.ai_deleted.title");
  const lines = [t("email.ai_deleted.line1", { service: details.service, by: details.by, date: formatDay(details.at, t) }), t("email.ai_deleted.line2")];
  return { to, subject: t("email.ai_deleted.subject"), text: `${title}\n\n${lines.join("\n")}\n`, html: layout(t, title, lines) };
}

/** Tells the person their paid reading is ready. Never includes the question or the reading; links only to it. */
/** The spread named in reading emails; an oracle reading (spec 2026-12-20 §7) names its own. */
export type EmailSpread = "one" | "three" | "season" | "ziwei" | "oracle_one" | "oracle_three" | "celtic";

export function readingReadyEmail(to: string, spread: EmailSpread, day: Date, url: string, t: EmailT = defaultEmailT): Mail {
  const title = t("email.ready.title");
  const lines = [t("email.ready.line1", { spread: t(`email.ready.spread_${spread}`), date: formatDay(day, t) }), t("email.ready.line2")];
  return { to, subject: t("email.ready.subject"), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t("email.ready.button"), url }) };
}

/** Tells the person their payment was refunded in full. */
/** A reading that failed before its held card was charged: the hold is let go, nothing was taken. */
export function holdReleasedEmail(to: string, amount: string, url: string, t: EmailT = defaultEmailT): Mail {
  const title = t("email.released.title");
  const lines = [t("email.released.line1", { amount }), t("email.released.line2")];
  return { to, subject: t("email.released.subject"), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t("email.released.button"), url }) };
}

export function refundedEmail(to: string, amount: string, url: string, t: EmailT = defaultEmailT): Mail {
  const title = t("email.refunded.title");
  const lines = [t("email.refunded.line1", { amount }), t("email.refunded.line2")];
  return { to, subject: t("email.refunded.subject"), text: `${title}\n\n${lines.join("\n")}\n\n${url}\n`, html: layout(t, title, lines, { label: t("email.refunded.button"), url }) };
}

/**
 * Tells the owner about prices changed in one save, in one email. One change reads as a sentence; several get a
 * heading with the count, who and when, then one line per price.
 */
export function priceChangedEmail(to: string, d: { changes: { what: string; from: string; to: string }[]; by: string; at: Date }, t: EmailT = defaultEmailT): Mail {
  const date = formatDay(d.at, t);
  const one = d.changes.length === 1 ? d.changes[0]! : null;
  const count = String(d.changes.length);
  const title = one ? t("email.price_changed.title") : t("email.price_changed.title_many", { count });
  const lines = one
    ? [t("email.price_changed.line1", { ...one, by: d.by, date }), t("email.price_changed.line2")]
    : [t("email.price_changed.summary", { by: d.by, date }), ...d.changes.map((c) => t("email.price_changed.item", { ...c })), t("email.price_changed.line2")];
  const subject = one ? t("email.price_changed.subject") : t("email.price_changed.subject_many", { count });
  return { to, subject, text: `${title}\n\n${lines.join("\n")}\n`, html: layout(t, title, lines) };
}

/** Tells the owner an order was refunded from the portal. */
export function manualRefundEmail(to: string, d: { amount: string; account: string; by: string; reason: string; at: Date }, t: EmailT = defaultEmailT): Mail {
  const title = t("email.manual_refund.title");
  const lines = [t("email.manual_refund.line1", { amount: d.amount, account: d.account, by: d.by, reason: d.reason, date: formatDay(d.at, t) }), t("email.manual_refund.line2")];
  return { to, subject: t("email.manual_refund.subject"), text: `${title}\n\n${lines.join("\n")}\n`, html: layout(t, title, lines) };
}

type ReaderMailKind =
  | "reader_offered"
  | "reader_digest"
  | "reader_hold_ending"
  | "reader_follow_up"
  | "reader_flagged"
  | "reader_ready"
  | "reader_assigned"
  | "reader_reassigned"
  | "follow_up_answered"
  | "follow_up_delayed"
  | "payout_marked"
  | "owner_no_reader"
  | "owner_follow_up_missed"
  | "owner_profile_waiting"
  | "owner_ai_paused"
  | "owner_ai_cap";

/** Reader-reading emails: a heading, two paragraphs and, with a link, a button. None names the question or an email address. */
function simple(t: EmailT, to: string, kind: ReaderMailKind, values: Record<string, string>, url?: string): Mail {
  const title = t(`email.${kind}.title`, values);
  const lines = [t(`email.${kind}.line1`, values), t(`email.${kind}.line2`, values)];
  const action = url ? { label: t(`email.${kind}.button` as EmailKey), url } : undefined;
  return { to, subject: t(`email.${kind}.subject`, values), text: `${title}\n\n${lines.join("\n")}\n${url ? `\n${url}\n` : ""}`, html: layout(t, title, lines, action) };
}

/** Offers a reader a request. Only the person's first name and the spread; never the question or their email. */
/** A spread's name inside a sentence: "one card" in lower case, but Zi Wei Dou Shu keeps its capitals. */
const spreadInLine = (t: EmailT, spread: Exclude<EmailSpread, "season">) => (spread === "ziwei" ? t("email.ready.spread_ziwei") : t(`email.ready.spread_${spread}`).toLowerCase());

/** `firstName`: for a Zi Wei request, its ZW- number (readers never see that person's name). */
export const readerOfferedEmail = (to: string, firstName: string, spread: Exclude<EmailSpread, "season">, hours: number, url: string, t: EmailT = defaultEmailT): Mail =>
  simple(t, to, "reader_offered", { name: firstName, spread: spreadInLine(t, spread), hours: String(hours) }, url);
/** Tells the person a real reader's reply is ready. Never includes the question or the reply. */
export const readerReadyEmail = (to: string, spread: Exclude<EmailSpread, "season">, day: Date, url: string, t: EmailT = defaultEmailT): Mail =>
  simple(t, to, "reader_ready", { spread: t(`email.ready.spread_${spread}`), date: formatDay(day, t) }, url);
/** A reading staff gave to this reader. First name and spread only. */
export const readerAssignedEmail = (to: string, firstName: string, spread: Exclude<EmailSpread, "season">, url: string, t: EmailT = defaultEmailT): Mail =>
  simple(t, to, "reader_assigned", { name: firstName, spread: spreadInLine(t, spread) }, url);
export const readerQueueDigestEmail = (to: string, count: number, url: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "reader_digest", { count: String(count) }, url);
export const readerHoldEndingEmail = (to: string, url: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "reader_hold_ending", {}, url);
export const readerFollowUpEmail = (to: string, url: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "reader_follow_up", {}, url);
export const readerFlaggedEmail = (to: string, url: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "reader_flagged", {}, url);
export const readerReassignedEmail = (to: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "reader_reassigned", {});
export const followUpAnsweredEmail = (to: string, url: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "follow_up_answered", {}, url);
export const followUpDelayedEmail = (to: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "follow_up_delayed", {});
/** `amounts` is already formatted, e.g. "SGD 120.00, USD 40.00". */
export const payoutMarkedEmail = (to: string, month: string, amounts: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "payout_marked", { month, amounts });
export const ownerNoReaderEmail = (to: string, readingRef: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "owner_no_reader", { ref: readingRef });
export const ownerFollowUpMissedEmail = (to: string, readingRef: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "owner_follow_up_missed", { ref: readingRef });
/** AI sales stopped by the safety stop: how many readings were refunded. No question, no person. */
export const ownerAiPausedEmail = (to: string, count: number, t: EmailT = defaultEmailT): Mail => simple(t, to, "owner_ai_paused", { count: String(count) });
/** The day's AI spend reached the cap: what was spent and the cap. No question, no person. */
export const ownerCapEmail = (to: string, spent: string, cap: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "owner_ai_cap", { spent, cap });
export const ownerProfileWaitingEmail = (to: string, readerName: string, t: EmailT = defaultEmailT): Mail => simple(t, to, "owner_profile_waiting", { name: readerName });

/** The spread a paid reading's emails name: Zi Wei, an oracle spread, or the tarot spread. */
export const emailSpread = (service: "tarot" | "ziwei" | "oracle", spread: "one" | "three" | "celtic" | null): Exclude<EmailSpread, "season"> =>
  service === "ziwei" ? "ziwei" : service === "oracle" ? (spread === "three" ? "oracle_three" : "oracle_one") : (spread ?? "one");
