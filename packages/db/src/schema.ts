import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, char, check, customType, date, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** The languages Astro is written in (Plan 5 Part 4a). Drafts, previews and versions are per language. */
export const LOCALES = ["en", "zh"] as const;
export type Locale = (typeof LOCALES)[number];

/* ---------- Better Auth (property names match Better Auth's field names) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  timeZone: text("time_zone").notNull().default("UTC"),
  timeZoneChangedAt: ts("time_zone_changed_at"),
  checkInsEnabled: boolean("check_ins_enabled").notNull().default(true),
  /** Set by staff (admin portal). A disabled person can't sign in and has no sessions. */
  disabledAt: ts("disabled_at"),
  /** The language they use Astro in: "en" or "zh" (Plan 5 Part 4a). */
  locale: text("locale", { enum: LOCALES }).notNull().default("en"),
  /** Month and day ("MM-DD") for the Birthday spread (Plan 5 Part 4b); changeable once every 300 days. */
  birthday: text("birthday"),
  birthdaySetAt: ts("birthday_set_at"),
  /** The physical deck they last logged a draw with, preset on the log forms (Medieval Feathers, Part A). */
  logDeck: text("log_deck", { enum: ["astro", "medieval_feathers"] }).notNull().default("astro"),
  /** The deck Astro's own sealed draws use (Astro Marseille); guests always draw "astro". */
  deck: text("deck", { enum: ["astro", "astro_marseille"] }).notNull().default("astro"),
  /** The guidance card role chosen on Today (guidance card, 9 Dec): kept for the next draw. */
  guidanceRole: text("guidance_role", { enum: ["theme", "advice", "both", "none"] }).notNull().default("advice"),
  /** The Ask page's remembered guidance choice: a role for AI readings, "none" when it's off. */
  paidGuidance: text("paid_guidance", { enum: ["theme", "advice", "both", "none"] }).notNull().default("none"),
  /** The name of the person's own oracle deck, last typed on Log a draw (60 characters at most). */
  oracleDeckName: text("oracle_deck_name"),
  /** How they read cards on Today (three ways, 20 Dec): tarot only, oracle, or tarot with guidance cards. */
  readMode: text("read_mode", { enum: ["tarot", "oracle", "both"] }).notNull().default("tarot"),
  /** Ask's own remembered way to read (spec 2026-12-20 §4): Tarot or Oracle; a paid choice never changes Today's. */
  paidReadMode: text("paid_read_mode", { enum: ["tarot", "oracle"] }).notNull().default("tarot"),
  /**
   * Read with reversed cards (professional reader plan, Part 5). Off: every card is shown and read upright. Draws are
   * still sealed with their orientations, so Verify checks them as before.
   */
  readReversed: boolean("read_reversed").notNull().default(true)
}, (t) => [check("user_read_mode_check", sql`${t.readMode} in ('tarot', 'oracle', 'both')`), check("user_paid_read_mode_check", sql`${t.paidReadMode} in ('tarot', 'oracle')`), check("user_deck_check", sql`${t.deck} in ('astro', 'astro_marseille')`), check("user_guidance_role_check", sql`${t.guidanceRole} in ('theme', 'advice', 'both', 'none')`), check("user_paid_guidance_check", sql`${t.paidGuidance} in ('theme', 'advice', 'both', 'none')`), check("user_oracle_deck_name_check", sql`${t.oracleDeckName} is null or char_length(${t.oracleDeckName}) between 1 and 60`), check("user_locale_check", sql`${t.locale} in ('en', 'zh')`), check("user_log_deck_check", sql`${t.logDeck} in ('astro', 'medieval_feathers')`), check("user_birthday_check", sql`${t.birthday} is null or ${t.birthday} ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'`)]);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** Which Better Auth instance made the session. The app and the admin portal each accept only their own. */
    surface: text("surface", { enum: ["app", "admin"] }).notNull().default("app")
  },
  (t) => [index("session_user_idx").on(t.userId), check("session_surface_check", sql`${t.surface} in ('app', 'admin')`)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [index("account_user_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: ts("locked_until")
  },
  (t) => [index("two_factor_user_idx").on(t.userId), index("two_factor_secret_idx").on(t.secret)]
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull()
});

/* ---------- Draws ---------- */

export const drawSession = pgTable(
  "draw_session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestHash: text("guest_hash"),
    /**
     * A person reading through a partner's Telegram bot (Metadosi): `<partner>:<uuid>`, a random id the partner keeps per
     * person and bot. Astro never learns their Telegram id or name. One free reading per spread per day, like a member.
     */
    partnerSubject: text("partner_subject"),
    /** Tarot: one, three, season. Oracle (three ways, 20 Dec): a card of the day, Oracle three, or a log of the person's own oracle deck. */
    spread: text("spread", { enum: ["one", "three", "season", "oracle_one", "oracle_three", "oracle_own", "sao", "mbs", "paths", "celtic"] }).notNull(),
    localDay: date("local_day", { mode: "string" }).notNull(),
    timeZone: text("time_zone").notNull(),
    status: text("status", { enum: ["picking", "complete", "deleted"] }).notNull().default("picking"),
    private: boolean("private").notNull().default(false),
    /**
     * `daily`: a free daily draw (one per spread per day). `paid`: the cards of a paid question (paid_reading).
     * `own`: cards a person drew from their own physical deck and logged (Plan 5 Part 1).
     */
    kind: text("kind", { enum: ["daily", "paid", "own", "season"] }).notNull().default("daily"),
    /** `season`: a seasonal spread (Plan 5 Part 4b), keyed like `lny-2027`; one per account per key. */
    season: text("season"),
    /** Astro's sealed deck, or cards drawn from a physical deck by a reader or by the person (can't be verified). */
    source: text("source", { enum: ["sealed", "reader_deck", "own_deck"] }).notNull().default("sealed"),
    /** The deck the cards came from: "astro" or "astro_marseille" for sealed draws, a physical deck for logged ones. */
    deck: text("deck", { enum: ["astro", "astro_marseille", "medieval_feathers", "astro_oracle", "own_oracle"] }).notNull().default("astro"),
    /** The question logged with an own-deck draw (280 characters at most); null for every other kind. */
    question: text("question"),
    /** Professional reader plan, Part 3: the area a signed-in person chose to read for. Only the area, never their words. */
    focus: text("focus", { enum: ["self", "love", "work", "growth"] }),
    createdAt: ts("created_at").notNull().defaultNow(),
    completedAt: ts("completed_at"),
    /** Set when the person deleted this free reading: only the day and spread remain, so the day stays used. */
    deletedAt: ts("deleted_at")
  },
  (t) => [
    check("draw_session_spread_check", sql`${t.spread} in ('one', 'three', 'season', 'oracle_one', 'oracle_three', 'oracle_own', 'sao', 'mbs', 'paths', 'celtic')`),
    // The Celtic Cross (Part 5): only the cards of a paid AI reading.
    check("draw_session_celtic_check", sql`${t.spread} <> 'celtic' or (${t.kind} = 'paid' and ${t.source} = 'sealed')`),
    // Professional spreads (Part 5): members' daily draws from Astro's own decks.
    check("draw_session_extra_check", sql`${t.spread} not in ('sao', 'mbs', 'paths') or (${t.userId} is not null and ${t.kind} = 'daily' and ${t.source} = 'sealed')`),
    check("draw_session_focus_check", sql`${t.focus} is null or (${t.focus} in ('self', 'love', 'work', 'growth') and ${t.userId} is not null)`),
    // Oracle readings: Astro Oracle draws are members' daily or paid readings; own oracle decks are logs. No guests or partners.
    check(
      "draw_session_oracle_check",
      sql`(${t.spread} in ('oracle_one', 'oracle_three')) = (${t.deck} = 'astro_oracle') and (${t.spread} = 'oracle_own') = (${t.deck} = 'own_oracle') and (${t.deck} <> 'astro_oracle' or (${t.source} = 'sealed' and ${t.kind} in ('daily', 'paid'))) and (${t.deck} <> 'own_oracle' or (${t.source} = 'own_deck' and ${t.kind} = 'own')) and (${t.spread} not like 'oracle%' or (${t.guestHash} is null and ${t.partnerSubject} is null))`
    ),
    check("draw_session_status_check", sql`${t.status} in ('picking', 'complete', 'deleted')`),
    check("draw_session_actor_check", sql`num_nonnulls(${t.userId}, ${t.guestHash}, ${t.partnerSubject}) = 1`),
    check("draw_session_partner_check", sql`${t.partnerSubject} is null or (${t.partnerSubject} ~ '^[a-z]{2,16}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and ${t.kind} in ('daily', 'paid'))`),
    check("draw_session_kind_check", sql`${t.kind} in ('daily', 'paid', 'own', 'season')`),
    check("draw_session_season_check", sql`(${t.kind} = 'season') = (${t.season} is not null) and (${t.kind} <> 'season' or ${t.userId} is not null) and (${t.kind} = 'season') = (${t.spread} = 'season') and (${t.season} is null or ${t.season} ~ '^(lny|mid-autumn|new-year|birthday)-[0-9]{4}$')`),
    uniqueIndex("draw_session_season_uq").on(t.userId, t.season).where(sql`${t.kind} = 'season'`),
    check("draw_session_source_check", sql`${t.source} in ('sealed', 'reader_deck', 'own_deck')`),
    check("draw_session_deck_check", sql`${t.deck} in ('astro', 'astro_oracle', 'own_oracle') or (${t.deck} = 'astro_marseille' and ${t.source} = 'sealed') or (${t.deck} = 'medieval_feathers' and ${t.source} in ('reader_deck', 'own_deck'))`),
    check("draw_session_question_check", sql`${t.question} is null or (${t.kind} = 'own' and char_length(${t.question}) <= 280)`),
    uniqueIndex("draw_session_user_day_uq").on(t.userId, t.spread, t.localDay).where(sql`${t.userId} is not null and ${t.kind} = 'daily'`),
    uniqueIndex("draw_session_guest_day_uq").on(t.guestHash, t.localDay).where(sql`${t.guestHash} is not null`),
    uniqueIndex("draw_session_partner_day_uq").on(t.partnerSubject, t.spread, t.localDay).where(sql`${t.partnerSubject} is not null and ${t.kind} = 'daily'`),
    index("draw_session_partner_created_idx").on(t.createdAt).where(sql`${t.partnerSubject} is not null`),
    index("draw_session_user_completed_idx").on(t.userId, t.completedAt),
    index("draw_session_guest_created_idx").on(t.createdAt).where(sql`${t.guestHash} is not null`),
    index("draw_session_own_day_idx").on(t.userId, t.localDay).where(sql`${t.kind} = 'own'`)
  ]
);

export const drawDeck = pgTable(
  "draw_deck",
  {
    sessionId: uuid("session_id").notNull().references(() => drawSession.id, { onDelete: "cascade" }),
    /** `oracle`: an Astro Oracle reading's 52 cards, always upright (three ways, 20 Dec). */
    stage: text("stage", { enum: ["single", "majors", "minors", "oracle"] }).notNull(),
    order: text("order").array().notNull(),
    orientations: text("orientations").array().notNull(),
    salt: text("salt").notNull(),
    fingerprint: char("fingerprint", { length: 32 }).notNull(),
    picks: integer("picks").array().notNull().default(sql`'{}'::integer[]`)
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.stage] }),
    check("draw_deck_stage_check", sql`${t.stage} in ('single', 'majors', 'minors', 'oracle')`),
    check("draw_deck_oracle_check", sql`${t.stage} <> 'oracle' or (cardinality(${t.order}) = 52 and ${t.orientations} <@ array['upright']::text[])`)
  ]
);

/**
 * A reading's guidance card (spec 2026-12-09): one Astro Oracle card, sealed and picked like the tarot, or typed from
 * the person's own oracle deck. Linked to its draw, or (Part B) to a paid reading whose draw may not exist yet.
 * `role` is null only on a real reader's paid reading not yet delivered; the reader sets it.
 */
export const guidanceCard = pgTable(
  "guidance_card",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").unique().references(() => drawSession.id, { onDelete: "cascade" }),
    paidReadingId: uuid("paid_reading_id").unique().references((): AnyPgColumn => paidReading.id, { onDelete: "cascade" }),
    /** Theme or Advice; Both (spec 2026-12-20 §6): `pick` is the Theme card and `advice_pick` the Advice card, from this one shuffle. */
    role: text("role", { enum: ["theme", "advice", "both"] }),
    source: text("source", { enum: ["sealed", "own_deck"] }).notNull(),
    order: text("order").array(),
    salt: text("salt"),
    fingerprint: char("fingerprint", { length: 32 }),
    pick: smallint("pick"),
    deckName: text("deck_name"),
    cardName: text("card_name"),
    message: text("message"),
    createdAt: ts("created_at").notNull().defaultNow(),
    pickedAt: ts("picked_at"),
    /** Both: the Advice card's place in the same shuffle, picked after the tarot. */
    advicePick: smallint("advice_pick"),
    advicePickedAt: ts("advice_picked_at"),
    /** Drawn by Astro at random because the person left it (a paid reading's 7-day or, reader-picked, 24-hour rule). */
    autoPicked: boolean("auto_picked").notNull().default(false)
  },
  (t) => [
    check("guidance_card_link_check", sql`(${t.sessionId} is null) <> (${t.paidReadingId} is null)`),
    check("guidance_card_role_check", sql`${t.role} is null or ${t.role} in ('theme', 'advice', 'both')`),
    // Both: sealed only; the Advice card comes after the Theme card and is never the same card.
    check(
      "guidance_card_both_check",
      sql`(${t.advicePick} is null) = (${t.advicePickedAt} is null) and (${t.role} = 'both' or ${t.advicePick} is null) and (${t.role} is distinct from 'both' or ${t.source} = 'sealed') and (${t.advicePick} is null or (${t.pick} is not null and ${t.advicePick} between 0 and 51 and ${t.advicePick} <> ${t.pick}))`
    ),
    check("guidance_card_role_set_check", sql`${t.role} is not null or ${t.paidReadingId} is not null`),
    check("guidance_card_source_check", sql`${t.source} in ('sealed', 'own_deck')`),
    check(
      "guidance_card_sealed_check",
      sql`${t.source} <> 'sealed' or (cardinality(${t.order}) = 52 and ${t.salt} is not null and ${t.fingerprint} is not null and ${t.deckName} is null and ${t.cardName} is null and ${t.message} is null and (${t.pick} is null or ${t.pick} between 0 and 51))`
    ),
    check(
      "guidance_card_typed_check",
      sql`${t.source} <> 'own_deck' or (${t.order} is null and ${t.salt} is null and ${t.fingerprint} is null and ${t.pick} is null and ${t.paidReadingId} is null and char_length(${t.cardName}) between 1 and 60 and (${t.deckName} is null or char_length(${t.deckName}) between 1 and 60) and (${t.message} is null or char_length(${t.message}) between 1 and 280))`
    ),
    check("guidance_card_picked_check", sql`(${t.pick} is null) = (${t.pickedAt} is null)`)
  ]
);

/**
 * A card from the person's own oracle deck, logged on its own (three ways, 20 Dec): its name and their own words,
 * in drawing order. Only for `oracle_own` logs; Astro adds no meaning to it.
 */
export const ownOracleCard = pgTable(
  "own_oracle_card",
  {
    sessionId: uuid("session_id").notNull().references(() => drawSession.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    cardName: text("card_name").notNull(),
    message: text("message")
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.position] }),
    check("own_oracle_card_position_check", sql`${t.position} between 1 and 3`),
    check("own_oracle_card_name_check", sql`char_length(${t.cardName}) between 1 and 60`),
    check("own_oracle_card_message_check", sql`${t.message} is null or char_length(${t.message}) between 1 and 280`)
  ]
);

export const readingNote = pgTable(
  "reading_note",
  {
    sessionId: uuid("session_id").primaryKey().references(() => drawSession.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [check("reading_note_body_length", sql`char_length(${t.body}) <= 2000`)]
);

export const checkIn = pgTable(
  "check_in",
  {
    sessionId: uuid("session_id").primaryKey().references(() => drawSession.id, { onDelete: "cascade" }),
    outcome: text("outcome", { enum: ["fit", "partly", "not", "skipped"] }).notNull(),
    note: text("note"),
    createdAt: ts("created_at").notNull().defaultNow()
  },
  (t) => [
    check("check_in_outcome_check", sql`${t.outcome} in ('fit', 'partly', 'not', 'skipped')`),
    check("check_in_note_length", sql`${t.note} is null or char_length(${t.note}) <= 500`)
  ]
);

export const guestDayCap = pgTable(
  "guest_day_cap",
  {
    ipHash: text("ip_hash").notNull(),
    localDay: date("local_day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0)
  },
  (t) => [primaryKey({ columns: [t.ipHash, t.localDay] })]
);

/* ---------- Settings and development mail ---------- */

export const appSetting = pgTable("app_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull()
});

/** Development and test only: the outbox mail driver writes here instead of sending. */
export const mailOutbox = pgTable("mail_outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  text: text("text").notNull(),
  createdAt: ts("created_at").notNull().defaultNow()
});

/* ---------- Admin portal ---------- */

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

export const STAFF_ROLES = ["owner", "admin", "moderator"] as const;
/** What an invite can carry: a portal role or the reader role (readers work in the app). */
export const INVITE_ROLES = ["admin", "moderator", "reader"] as const;

/** One active role per person. Exactly one active owner (unique partial index). */
export const staffRole = pgTable(
  "staff_role",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: STAFF_ROLES }).notNull(),
    grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
    grantedAt: ts("granted_at").notNull().defaultNow(),
    revokedAt: ts("revoked_at")
  },
  (t) => [
    check("staff_role_role_check", sql`${t.role} in ('owner', 'admin', 'moderator')`),
    uniqueIndex("staff_role_one_owner_uq").on(sql`(true)`).where(sql`${t.role} = 'owner' and ${t.revokedAt} is null`)
  ]
);

export const invite = pgTable(
  "invite",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    role: text("role", { enum: INVITE_ROLES }).notNull(),
    tokenHash: bytea("token_hash").notNull().unique(),
    invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at")
  },
  (t) => [check("invite_role_check", sql`${t.role} in ('admin', 'moderator', 'reader')`), index("invite_email_idx").on(sql`lower(${t.email})`)]
);

/** The reader role, held alone or beside a portal role. Active while revoked_at is null; never deleted. */
export const readerRole = pgTable("reader_role", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
  grantedAt: ts("granted_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at")
});

/** A role offered to an existing account: the reader role, a portal role, or both. Accepted only by that account. */
export const roleOffer = pgTable(
  "role_offer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    reader: boolean("reader").notNull(),
    portalRole: text("portal_role", { enum: ["admin", "moderator"] }),
    offeredBy: text("offered_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at")
  },
  (t) => [
    check("role_offer_portal_role_check", sql`${t.portalRole} in ('admin', 'moderator')`),
    check("role_offer_something_check", sql`${t.reader} or ${t.portalRole} is not null`),
    index("role_offer_user_idx").on(t.userId)
  ]
);

/** Which published version of the reader guidelines each reader accepted (0 = the built-in default). */
export const guidelineAcceptance = pgTable(
  "guideline_acceptance",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    version: bigint("version", { mode: "number" }).notNull(),
    acceptedAt: ts("accepted_at").notNull().defaultNow()
  },
  (t) => [primaryKey({ columns: [t.userId, t.version] })]
);

/**
 * A reader's private record of a reading done outside the app. Only the app's database user can reach it, and every
 * query is filtered by the signed-in reader with an active reader role. Deleted with the account.
 */
export const readerLogEntry = pgTable(
  "reader_log_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    readerId: text("reader_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    readOn: date("read_on", { mode: "string" }).notNull(),
    place: text("place", { enum: ["in_person", "online", "event"] }).notNull(),
    name: text("name").notNull(),
    question: text("question"),
    notes: text("notes"),
    consent: boolean("consent").notNull(),
    spread: text("spread", { enum: ["one", "three_any", "three_pairs"] }).notNull(),
    cards: jsonb("cards").notNull(),
    deck: text("deck", { enum: ["astro", "medieval_feathers"] }).notNull().default("astro"),
    /** An oracle card from the reader's own deck, in their words: { role, deck?, card, words? } (guidance card). */
    guidance: jsonb("guidance"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [
    check("reader_log_entry_guidance_check", sql`${t.guidance} is null or (jsonb_typeof(${t.guidance}) = 'object' and octet_length(${t.guidance}::text) <= 2000)`),
    check("reader_log_entry_deck_check", sql`${t.deck} in ('astro', 'medieval_feathers')`),
    check("reader_log_entry_place_check", sql`${t.place} in ('in_person', 'online', 'event')`),
    check("reader_log_entry_spread_check", sql`${t.spread} in ('one', 'three_any', 'three_pairs')`),
    check("reader_log_entry_name_check", sql`char_length(${t.name}) between 1 and 60`),
    check("reader_log_entry_question_check", sql`char_length(${t.question}) <= 280`),
    check("reader_log_entry_notes_check", sql`char_length(${t.notes}) <= 4000`),
    index("reader_log_entry_reader_idx").on(t.readerId, sql`${t.readOn} desc`)
  ]
);

/** Append-only: a trigger rejects UPDATE and DELETE, and runtime roles may only INSERT. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorId: text("actor_id"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    summary: jsonb("summary").notNull().default(sql`'{}'::jsonb`),
    ipHash: text("ip_hash"),
    at: ts("at").notNull().defaultNow()
  },
  (t) => [index("audit_log_at_idx").on(t.at), index("audit_log_actor_idx").on(t.actorId, t.at)]
);

/** A check that a column holds one of the listed values. */
const inList = (col: unknown, list: readonly string[]) => sql`${col} in (${sql.raw(list.map((v) => `'${v}'`).join(", "))})`;

export const AI_PROVIDERS = ["anthropic", "openai", "gemini", "openai_compatible", "workers_ai"] as const;

/** An AI service the owner added. The key is AES-256-GCM encrypted (see @astro/server ai/crypto). */
/**
 * What the app's AI calls cost each UTC day, in millionths of a dollar, from each reply's tokens and its service's
 * prices. At the daily cap AI readings and paid challenges stop selling; alertedAt marks the owner's one email.
 */
export const aiSpend = pgTable("ai_spend", {
  day: date("day", { mode: "string" }).primaryKey(),
  microUsd: bigint("micro_usd", { mode: "number" }).notNull().default(0),
  alertedAt: ts("alerted_at")
});

export const aiService = pgTable(
  "ai_service",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider", { enum: AI_PROVIDERS }).notNull(),
    name: text("name").notNull(),
    company: text("company").notNull(),
    baseUrl: text("base_url"),
    model: text("model").notNull(),
    keyCiphertext: bytea("key_ciphertext"),
    keyIv: bytea("key_iv"),
    keyLast4: text("key_last4"),
    enabled: boolean("enabled").notNull().default(true),
    maxTokens: integer("max_tokens").notNull().default(1200),
    /** Price per million tokens in millionths of a dollar ($0.15 = 150000), from the company's price page; 0 = free. */
    priceInMicro: integer("price_in_micro").notNull().default(0),
    priceOutMicro: integer("price_out_micro").notNull().default(0),
    temperature: real("temperature").notNull().default(0.7),
    timeoutMs: integer("timeout_ms").notNull().default(30_000),
    lastTestAt: ts("last_test_at"),
    lastTestOk: boolean("last_test_ok"),
    lastError: text("last_error"),
    /** When a paid reading's call last failed (lastError then holds why); shown until the next test. */
    lastErrorAt: ts("last_error_at"),
    cooldownUntil: ts("cooldown_until"),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [
    check("ai_service_provider_check", inList(t.provider, AI_PROVIDERS)),
    check("ai_service_base_url_check", sql`(${t.provider} = 'openai_compatible') = (${t.baseUrl} is not null)`)
  ]
);

export const AI_ROLES = ["writer", "checker_1", "checker_2"] as const;

/** Ordered services per role: position 0 is the main service, 1+ are fallbacks. */
export const aiRoleSlot = pgTable(
  "ai_role_slot",
  {
    role: text("role", { enum: AI_ROLES }).notNull(),
    position: smallint("position").notNull(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => aiService.id, { onDelete: "cascade" })
  },
  (t) => [primaryKey({ columns: [t.role, t.position] }), check("ai_role_slot_role_check", sql`${t.role} in ('writer', 'checker_1', 'checker_2')`)]
);

export const authSchema = { user, session, account, verification, twoFactor, rateLimit };

// Text editing (plan 3, part B). Drafts per key, published snapshots per kind, and short-lived previews.
export const TEXT_KINDS = ["landing", "app", "meanings", "terms", "privacy", "guidelines"] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

/** A draft override for one key (catalogue key, or "<card>.<field>" for meanings) in one language. Live only once published. */
export const textOverride = pgTable(
  "text_override",
  {
    key: text("key").notNull(),
    locale: text("locale", { enum: LOCALES }).notNull().default("en"),
    kind: text("kind", { enum: TEXT_KINDS }).notNull(),
    value: text("value").notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    primaryKey({ name: "text_override_key_locale_pk", columns: [t.key, t.locale] }),
    check("text_override_kind_check", sql`${t.kind} in ('landing', 'app', 'meanings', 'terms', 'privacy', 'guidelines')`),
    check("text_override_locale_check", sql`${t.locale} in ('en', 'zh')`)
  ]
);

/** A published set of overrides for one kind and language. The newest row per kind and language is live; older rows are history. */
export const textVersion = pgTable(
  "text_version",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: text("kind", { enum: TEXT_KINDS }).notNull(),
    locale: text("locale", { enum: LOCALES }).notNull().default("en"),
    snapshot: jsonb("snapshot").$type<Record<string, string>>().notNull(),
    publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note")
  },
  (t) => [
    check("text_version_kind_check", sql`${t.kind} in ('landing', 'app', 'meanings', 'terms', 'privacy', 'guidelines')`),
    check("text_version_locale_check", sql`${t.locale} in ('en', 'zh')`),
    index("text_version_kind_idx").on(t.kind, t.id),
    index("text_version_kind_locale_idx").on(t.kind, t.locale, t.id)
  ]
);

/** A draft snapshot the app shows for 30 minutes to whoever has the id (?astro-preview=<id>). */
export const textPreview = pgTable(
  "text_preview",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: TEXT_KINDS }).notNull(),
    locale: text("locale", { enum: LOCALES }).notNull().default("en"),
    snapshot: jsonb("snapshot").$type<Record<string, string>>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull()
  },
  (t) => [check("text_preview_kind_check", sql`${t.kind} in ('landing', 'app', 'meanings', 'terms', 'privacy', 'guidelines')`), check("text_preview_locale_check", sql`${t.locale} in ('en', 'zh')`)]
);

/* ---------- Paid readings (Plan 4 Part 2a) ---------- */

export const PAID_STATUSES = ["awaiting_payment", "expired", "picking", "writing", "ready", "refunding", "refunded", "offered", "queued", "claimed", "reader_picking", "checking", "follow_up", "answered"] as const;
export const PAID_STEPS = ["write", "check_1", "check_2", "revise", "screen_1", "screen_2"] as const;
export const REFUND_REASONS = ["checks_failed", "no_service", "unsafe_question", "stuck", "amount_mismatch", "manual", "no_reader", "cancelled", "oracle_off"] as const;
/** What a reader says they focus on (profile tags). */
export const READER_FOCUS = ["love", "career", "growth", "family", "spiritual", "general"] as const;
export const CURRENCIES = ["sgd", "usd"] as const;
/** What a paid reading can be paid in: the app's currencies, and Telegram Stars (xtr) for a partner's order only. */
export const PAID_CURRENCIES = [...CURRENCIES, "xtr"] as const;
export const PRODUCTS = ["ai_reading", "reader_reading", "challenge", "daily_pass", "ziwei_ai", "ziwei_reader"] as const;
/** A price row's option: a reading's spread, or a Daily pass's length (14 or 30 days), or a Zi Wei reading's scope. */
export const PRICE_SPREADS = ["one", "three", "d14", "d30", "decade", "year", "question", "chart", "pair", "celtic"] as const;
/** The options each product is sold in. */
export const SPREADS_OF = { ai_reading: ["one", "three", "celtic"], reader_reading: ["one", "three"], challenge: ["one", "three"], daily_pass: ["d14", "d30"], ziwei_ai: ["decade", "year", "question", "chart", "pair"], ziwei_reader: ["decade", "year", "question", "chart"] } as const;
/** Stripe's test mode (sandbox, test cards) or live mode (real money). Each has its own keys and prices. */
export const STRIPE_MODES = ["test", "live"] as const;
export type StripeMode = (typeof STRIPE_MODES)[number];
export type PaidStatus = (typeof PAID_STATUSES)[number];
export type PaidStep = (typeof PAID_STEPS)[number];
export type RefundReason = (typeof REFUND_REASONS)[number];
export type Currency = (typeof CURRENCIES)[number];
export type Product = (typeof PRODUCTS)[number];

/** One paid question: from checkout to a checked reading or a full refund. Question and reading text never leave the app. */
export const paidReading = pgTable(
  "paid_reading",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The person who paid in the app. Null for a partner's order (partnerSubject), which has no Astro account. */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["ai", "reader"] }).notNull().default("ai"),
    /** A tarot reading's spread; null for a Zi Wei reading, which reads a chart instead of cards. */
    spread: text("spread", { enum: ["one", "three", "celtic"] }),
    /** tarot (cards), ziwei (a Zi Wei Dou Shu chart, Part C2), or oracle (Astro Oracle cards alone, spec 2026-12-20 §7). */
    service: text("service", { enum: ["tarot", "ziwei", "oracle"] }).notNull().default("tarot"),
    /** A Zi Wei reading reads the current decade, this year, or a question. */
    ziweiScope: text("ziwei_scope", { enum: ["decade", "year", "question", "chart", "pair"] }),
    /** The chart and timing it was bought with, sealed under ZIWEI_DATA_KEY (reading id bound in). Never birth details. */
    ziweiSealed: bytea("ziwei_sealed"),
    /**
     * A Zi Wei reader reading only (Part D2): the birth details the chart was cast from, sealed under ZIWEI_DATA_KEY,
     * for the reader holding it. Wiped when the request closes (delivered and the follow-up window over, answered, or refunded).
     */
    ziweiBirth: bytea("ziwei_birth"),
    question: text("question").notNull(),
    currency: text("currency", { enum: PAID_CURRENCIES }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    /** The Stripe mode it was paid in: its refund and confirmation always use that mode's key. */
    stripeMode: text("stripe_mode", { enum: STRIPE_MODES }).notNull().default("test"),
    status: text("status", { enum: PAID_STATUSES }).notNull().default("awaiting_payment"),
    step: text("step", { enum: PAID_STEPS }),
    tries: smallint("tries").notNull().default(0),
    revised: boolean("revised").notNull().default(false),
    stripeSessionId: text("stripe_session_id").unique(),
    paymentIntent: text("payment_intent"),
    drawSessionId: uuid("draw_session_id").references(() => drawSession.id, { onDelete: "set null" }),
    /** Role → { id, company } of the services this reading uses. */
    services: jsonb("services"),
    /** The current draft: { paragraphs, closing }. */
    draft: jsonb("draft"),
    /** Check results per checker: { check_1: { pass, issues }, check_2: … }. */
    checks: jsonb("checks"),
    refundReason: text("refund_reason", { enum: REFUND_REASONS }),
    refundId: text("refund_id"),
    /** A problem the person reported: { kind, note, at }. */
    problem: jsonb("problem"),
    /** Each failed AI try: [{ at, step, company, failure, error }]. Never the reply itself; staff see it in Orders. */
    failures: jsonb("failures"),
    /**
     * The card was only held at checkout (capture_method manual): it's charged once the reading is delivered
     * (capturedAt), and a reading that fails before then lets the hold go, so there's no refund and no Stripe fee.
     */
    held: boolean("held").notNull().default(false),
    capturedAt: ts("captured_at"),
    /** The language it was bought in: its AI reading (and any challenge) is written in it (Plan 5 Part 4a). */
    locale: text("locale", { enum: LOCALES }).notNull().default("en"),
    timeZone: text("time_zone").notNull(),
    localDay: date("local_day", { mode: "string" }).notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    paidAt: ts("paid_at"),
    pickedAt: ts("picked_at"),
    readyAt: ts("ready_at"),
    refundedAt: ts("refunded_at"),
    progressAt: ts("progress_at").notNull().defaultNow(),
    confirmCheckedAt: ts("confirm_checked_at"),
    // Reader readings (Part 2b). The reader never sees the person's email; the portal never sees question, reply or follow-up.
    chosenReaderId: text("chosen_reader_id").references(() => user.id, { onDelete: "set null" }),
    readerId: text("reader_id").references(() => user.id, { onDelete: "set null" }),
    pickedBy: text("picked_by", { enum: ["person", "reader"] }).notNull().default("person"),
    offerUntil: ts("offer_until"),
    holdUntil: ts("hold_until"),
    holdWarnedAt: ts("hold_warned_at"),
    deadlineAt: ts("deadline_at"),
    deliveredAt: ts("delivered_at"),
    followUpUntil: ts("follow_up_until"),
    misses: smallint("misses").notNull().default(0),
    /** The delivered reply: { paragraphs, closing }. */
    reply: jsonb("reply"),
    replyDraft: jsonb("reply_draft"),
    replyChecked: boolean("reply_checked"),
    /** The checkers' notes on the last send, or { kind: "no_service" }. */
    checkNotes: jsonb("check_notes"),
    followUpQuestion: text("follow_up_question"),
    followUpAnswer: text("follow_up_answer"),
    followUpDraft: text("follow_up_draft"),
    /**
     * A partner's AI insight (Telegram through Metadosi, spec 2026-12-10): the partner's person (`metadosi:<uuid>`, as on
     * draw_session), its Telegram Stars charge id (unique, so a repeated order is one reading), and when the partner was
     * told the outcome. Paid in Stars (currency xtr): no Stripe, no email; a refund is the partner's to make.
     */
    partnerSubject: text("partner_subject"),
    partnerCharge: text("partner_charge").unique(),
    partnerToldAt: ts("partner_told_at")
  },
  (t) => [
    check("paid_reading_owner_check", sql`num_nonnulls(${t.userId}, ${t.partnerSubject}) = 1`),
    check(
      "paid_reading_partner_check",
      // Paid on the partner's side: in Telegram Stars (xtr, the charge id), or with a reading bought from the partner by
      // card (sgd or usd, the reading's share of the pack price; the charge is the partner's credit-use id, mdc_…).
      sql`${t.partnerSubject} is null or (${t.partnerSubject} ~ '^[a-z]{2,16}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and ${t.kind} = 'ai' and not ${t.held} and char_length(${t.partnerCharge}) between 1 and 255 and (${t.currency} = 'xtr' or (${t.currency} in ('sgd', 'usd') and ${t.partnerCharge} ~ '^mdc_[A-Za-z0-9_-]{43}$')))`
    ),
    check("paid_reading_xtr_check", sql`${t.currency} <> 'xtr' or ${t.partnerSubject} is not null`),
    check("paid_reading_kind_check", sql`${t.kind} in ('ai', 'reader')`),
    check("paid_reading_stripe_mode_check", inList(t.stripeMode, STRIPE_MODES)),
    check("paid_reading_spread_check", sql`${t.spread} is null or ${t.spread} in ('one', 'three', 'celtic')`),
    // The Celtic Cross (professional reader plan, Part 5): AI tarot readings only, picked by the person.
    check("paid_reading_celtic_check", sql`${t.spread} is distinct from 'celtic' or (${t.kind} = 'ai' and ${t.service} = 'tarot' and ${t.pickedBy} = 'person')`),

    // A tarot or oracle reading has a spread; a Zi Wei reading has a scope and its sealed chart instead, and no cards.
    // The person always draws an oracle reading's cards (spec 2026-12-20 §13 call 2).
    check(
      "paid_reading_service_check",
      sql`${t.service} in ('tarot', 'ziwei', 'oracle') and (${t.service} <> 'ziwei') = (${t.spread} is not null) and (${t.service} = 'ziwei') = (${t.ziweiScope} is not null) and (${t.service} = 'ziwei') = (${t.ziweiSealed} is not null) and (${t.service} <> 'ziwei' or (${t.drawSessionId} is null and ${t.pickedBy} = 'person')) and (${t.service} <> 'oracle' or ${t.pickedBy} = 'person')`
    ),
    check("paid_reading_ziwei_scope_check", sql`${t.ziweiScope} is null or ${t.ziweiScope} in ('decade', 'year', 'question', 'chart', 'pair')`),
    check("paid_reading_ziwei_birth_check", sql`${t.ziweiBirth} is null or (${t.service} = 'ziwei' and ${t.kind} = 'reader' and octet_length(${t.ziweiBirth}) between 29 and 2048)`),
    check("paid_reading_ziwei_sealed_check", sql`${t.ziweiSealed} is null or octet_length(${t.ziweiSealed}) between 29 and 32768`),
    check("paid_reading_currency_check", inList(t.currency, PAID_CURRENCIES)),
    check("paid_reading_locale_check", sql`${t.locale} in ('en', 'zh')`),
    check("paid_reading_status_check", inList(t.status, PAID_STATUSES)),
    check("paid_reading_step_check", sql`${t.step} is null or ${inList(t.step, PAID_STEPS)}`),
    check("paid_reading_refund_reason_check", sql`${t.refundReason} is null or ${inList(t.refundReason, REFUND_REASONS)}`),
    // Empty for a general reading of an own-deck or seasonal draw (7 Dec); the Ask tab still requires a question.
    check("paid_reading_question_check", sql`char_length(${t.question}) <= 280`),
    check("paid_reading_amount_check", sql`${t.amountMinor} >= 1`),
    check("paid_reading_picked_by_check", sql`${t.pickedBy} in ('person', 'reader')`),
    check("paid_reading_follow_up_question_check", sql`${t.followUpQuestion} is null or char_length(${t.followUpQuestion}) between 1 and 500`),
    check("paid_reading_follow_up_answer_check", sql`${t.followUpAnswer} is null or char_length(${t.followUpAnswer}) between 1 and 2000`),
    index("paid_reading_kind_status_idx").on(t.kind, t.status, t.createdAt),
    index("paid_reading_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("paid_reading_status_progress_idx").on(t.status, t.progressAt),
    index("paid_reading_partner_idx").on(t.partnerSubject, t.createdAt).where(sql`${t.partnerSubject} is not null`),
    // The sweep's look for Zi Wei birth details to wipe: only the few readings still holding them.
    index("paid_reading_ziwei_birth_idx").on(t.status).where(sql`${t.ziweiBirth} is not null`)
  ]
);

/** What each product and spread costs in each currency, and its Stripe Price. A new amount sells only once synced. */
export const price = pgTable(
  "price",
  {
    product: text("product", { enum: PRODUCTS }).notNull(),
    spread: text("spread", { enum: PRICE_SPREADS }).notNull(),
    currency: text("currency", { enum: CURRENCIES }).notNull(),
    mode: text("mode", { enum: STRIPE_MODES }).notNull().default("test"),
    amountMinor: integer("amount_minor").notNull(),
    pendingMinor: integer("pending_minor"),
    stripePriceId: text("stripe_price_id"),
    stripeProductId: text("stripe_product_id"),
    syncError: text("sync_error"),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [
    primaryKey({ columns: [t.product, t.spread, t.currency, t.mode] }),
    check("price_mode_check", inList(t.mode, STRIPE_MODES)),
    check("price_product_check", inList(t.product, PRODUCTS)),
    check("price_spread_check", inList(t.spread, PRICE_SPREADS)),
    check("price_currency_check", inList(t.currency, CURRENCIES)),
    check("price_amount_check", sql`${t.amountMinor} >= 1`)
  ]
);

/** Stripe events already handled, so a retried event is acted on once. Kept 30 days. */
export const stripeEvent = pgTable("stripe_event", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: ts("received_at").notNull().defaultNow()
});

/**
 * When the paid readings sweep is next due. One row. The sweep runs through the readings queue (no cron trigger: Workers
 * Free allows 5 per account); claiming this row keeps it to one chain of sweep messages.
 */
export const sweepLease = pgTable(
  "sweep_lease",
  {
    id: smallint("id").primaryKey(),
    nextAt: timestamp("next_at", { withTimezone: true }).notNull()
  },
  (t) => [check("sweep_lease_one_row", sql`${t.id} = 1`)]
);

/** A reader's public profile. Changes wait in the pending fields until the owner approves them. */
export const readerProfile = pgTable(
  "reader_profile",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name"),
    bio: text("bio"),
    focus: text("focus").array().notNull().default(sql`'{}'::text[]`),
    pendingDisplayName: text("pending_display_name"),
    pendingBio: text("pending_bio"),
    pendingFocus: text("pending_focus").array(),
    approvedAt: ts("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
    takingRequests: boolean("taking_requests").notNull().default(false),
    checkDefault: boolean("check_default").notNull().default(true),
    /** New readers start locked to "always check"; only the owner unlocks. */
    checkLocked: boolean("check_locked").notNull().default(true),
    /** When this reader was last emailed about new queued requests. */
    digestAt: ts("digest_at"),
    /** The languages they read in, shown on their Ask card (Plan 5 Part 4a). */
    languages: text("languages").array().notNull().default(sql`'{en}'::text[]`),
    /** "I read oracle cards" (guidance card): only these readers get requests with a guidance card. */
    readsOracle: boolean("reads_oracle").notNull().default(false),
    /** "Reads Zi Wei Dou Shu": the reader asks; only an approval (owner or admin) lets Zi Wei requests reach them. */
    readsZiwei: boolean("reads_ziwei").notNull().default(false),
    ziweiApprovedAt: ts("ziwei_approved_at"),
    ziweiApprovedBy: text("ziwei_approved_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [
    check("reader_profile_display_name_check", sql`${t.displayName} is null or char_length(${t.displayName}) between 2 and 40`),
    check("reader_profile_bio_check", sql`${t.bio} is null or char_length(${t.bio}) <= 300`),
    check("reader_profile_pending_name_check", sql`${t.pendingDisplayName} is null or char_length(${t.pendingDisplayName}) between 2 and 40`),
    check("reader_profile_pending_bio_check", sql`${t.pendingBio} is null or char_length(${t.pendingBio}) <= 300`),
    check("reader_profile_languages_check", sql`cardinality(${t.languages}) between 1 and 2 and ${t.languages} <@ array['en', 'zh']::text[]`),
    check("reader_profile_ziwei_check", sql`${t.ziweiApprovedAt} is null or ${t.readsZiwei}`)
  ]
);

/** What a reader earned (or had taken back) for one reading. */
export const readerEarning = pgTable(
  "reader_earning",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    readingId: uuid("reading_id").references(() => paidReading.id, { onDelete: "set null" }),
    readerId: text("reader_id").references(() => user.id, { onDelete: "set null" }),
    currency: text("currency", { enum: CURRENCIES }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    kind: text("kind", { enum: ["earned", "reversed"] }).notNull(),
    month: date("month", { mode: "string" }).notNull(),
    payoutId: uuid("payout_id").references(() => readerPayout.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow()
  },
  (t) => [
    check("reader_earning_kind_check", sql`${t.kind} in ('earned', 'reversed')`),
    check("reader_earning_currency_check", inList(t.currency, CURRENCIES)),
    uniqueIndex("reader_earning_reading_kind_uq").on(t.readingId, t.kind),
    index("reader_earning_reader_month_idx").on(t.readerId, t.month)
  ]
);

/** A payout the owner made outside Astro and marked paid. */
export const readerPayout = pgTable(
  "reader_payout",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    readerId: text("reader_id").references(() => user.id, { onDelete: "set null" }),
    currency: text("currency", { enum: CURRENCIES }).notNull(),
    month: date("month", { mode: "string" }).notNull(),
    totalMinor: integer("total_minor").notNull(),
    note: text("note"),
    paidBy: text("paid_by").references(() => user.id, { onDelete: "set null" }),
    paidAt: ts("paid_at").notNull().defaultNow()
  },
  (t) => [
    check("reader_payout_currency_check", inList(t.currency, CURRENCIES)),
    check("reader_payout_note_check", sql`${t.note} is null or char_length(${t.note}) <= 200`),
    uniqueIndex("reader_payout_reader_month_uq").on(t.readerId, t.currency, t.month)
  ]
);

/** Day totals of things Astro doesn't otherwise store (Plan 5 Part 2). A day, a name and a number: never a person. */
export const COUNT_NAMES = ["share_image", "data_download", "reading_deleted"] as const;
export const dailyCount = pgTable(
  "daily_count",
  {
    day: date("day", { mode: "string" }).notNull(),
    name: text("name", { enum: COUNT_NAMES }).notNull(),
    n: integer("n").notNull().default(0)
  },
  (t) => [primaryKey({ columns: [t.day, t.name], name: "daily_count_day_name_pk" }), check("daily_count_name_check", inList(t.name, COUNT_NAMES))]
);

/** "Challenge this reading" (Plan 5 Part 3): at most one per AI reading, written and checked like the reading. */
export const CHALLENGE_STATUSES = ["awaiting_payment", "writing", "ready", "failed", "refunding", "refunded", "expired"] as const;
export const CHALLENGE_STEPS = ["write", "check_1", "check_2", "revise"] as const;
export const readingChallenge = pgTable(
  "reading_challenge",
  {
    paidReadingId: uuid("paid_reading_id")
      .primaryKey()
      .references(() => paidReading.id, { onDelete: "cascade" }),
    status: text("status", { enum: CHALLENGE_STATUSES }).notNull(),
    step: text("step", { enum: CHALLENGE_STEPS }),
    tries: smallint("tries").notNull().default(0),
    revised: boolean("revised").notNull().default(false),
    /** A free challenge that failed may be asked again once: this counts the runs. */
    attempts: smallint("attempts").notNull().default(1),
    services: jsonb("services"),
    draft: jsonb("draft"),
    checks: jsonb("checks"),
    failedAt: ts("failed_at"),
    /** Paid challenges only: what was charged, in which Stripe mode, and the payment and refund. */
    amountMinor: integer("amount_minor"),
    currency: text("currency", { enum: CURRENCIES }),
    stripeMode: text("stripe_mode", { enum: STRIPE_MODES }),
    stripeSessionId: text("stripe_session_id").unique(),
    paymentIntent: text("payment_intent"),
    refundId: text("refund_id"),
    paidAt: ts("paid_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    progressAt: ts("progress_at").notNull().defaultNow()
  },
  (t) => [
    check("reading_challenge_status_check", inList(t.status, CHALLENGE_STATUSES)),
    check("reading_challenge_step_check", sql`${t.step} is null or ${inList(t.step, CHALLENGE_STEPS)}`),
    index("reading_challenge_status_idx").on(t.status, t.progressAt)
  ]
);

/** Reviews of real readers (Plan 5 Part 3): one per reader reading, from the person who received it. */
export const readerReview = pgTable(
  "reader_review",
  {
    paidReadingId: uuid("paid_reading_id")
      .primaryKey()
      .references(() => paidReading.id, { onDelete: "cascade" }),
    /** What the reader's Desk reports a review by: never the reading's id. */
    ref: uuid("ref").notNull().defaultRandom().unique(),
    readerId: text("reader_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    stars: smallint("stars").notNull(),
    comment: text("comment"),
    commentStatus: text("comment_status", { enum: ["shown", "removed"] }).notNull().default("shown"),
    reportNote: text("report_note"),
    reportedAt: ts("reported_at"),
    removedBy: text("removed_by").references(() => user.id, { onDelete: "set null" }),
    removedAt: ts("removed_at"),
    createdAt: ts("created_at").notNull().defaultNow()
  },
  (t) => [
    check("reader_review_stars_check", sql`${t.stars} between 1 and 5`),
    check("reader_review_comment_check", sql`${t.comment} is null or char_length(${t.comment}) between 1 and 280`),
    check("reader_review_comment_status_check", sql`${t.commentStatus} in ('shown', 'removed')`),
    check("reader_review_report_note_check", sql`${t.reportNote} is null or char_length(${t.reportNote}) <= 180`),
    index("reader_review_reader_idx").on(t.readerId, t.createdAt)
  ]
);

/* ---------- Zi Wei Dou Shu (spec 2026-12-09 §7) ---------- */

/**
 * A person's birth details and the chart their browser worked out, sealed together with AES-GCM under the
 * ZIWEI_DATA_KEY secret (12-byte IV first, then the ciphertext; the user id is bound in as extra data). "Delete my
 * chart" empties `sealed` but keeps the dates, so deleting and saving again can't get round the change limit.
 */
export const ziweiProfile = pgTable(
  "ziwei_profile",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    sealed: bytea("sealed"),
    keyVersion: smallint("key_version").notNull().default(1),
    /** The engine and chart rules the chart was built with (`iztro@2.5.8 lny/next-day-zi/leap-15/sun-time`). */
    engine: text("engine"),
    /** The first save: changes are free for 24 hours after it. */
    savedAt: ts("saved_at").notNull().defaultNow(),
    /** The last save or change: after the first day, the next change is 30 days after this. */
    changedAt: ts("changed_at").notNull().defaultNow(),
    changeCount: integer("change_count").notNull().default(0)
  },
  (t) => [
    check("ziwei_profile_sealed_check", sql`${t.sealed} is null or octet_length(${t.sealed}) between 29 and 16384`),
    check("ziwei_profile_engine_check", sql`(${t.sealed} is null) = (${t.engine} is null) and (${t.engine} is null or char_length(${t.engine}) <= 80)`),
    check("ziwei_profile_key_version_check", sql`${t.keyVersion} >= 1`)
  ]
);

/** How a kept chart's person relates to the account holder (Part 6, owner 21 Dec 2026). */
export const ZIWEI_RELATIONS = ["partner", "parent", "child", "sibling", "friend", "other"] as const;
/** At most this many other people's charts per account, and this many adds per 30 days (delete-and-re-add counts). */
export const ZIWEI_PEOPLE_MAX = 5;
export const ZIWEI_PEOPLE_ADDS_PER_30D = 10;

/**
 * Charts the account holder keeps for other people (Part 6), with their permission (a required tick, kept as
 * `consentAt`). The birth details and chart are sealed under ZIWEI_DATA_KEY, bound to the owner and the row; the
 * name or nickname is sealed on its own, so it never travels with the chart (paid readings, the AI, readers).
 * The limits are kept by a trigger (migration 0048), under a per-account lock.
 */
export const ziweiPerson = pgTable(
  "ziwei_person",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    relation: text("relation", { enum: ZIWEI_RELATIONS }).notNull(),
    label: bytea("label").notNull(),
    sealed: bytea("sealed").notNull(),
    engine: text("engine").notNull(),
    keyVersion: smallint("key_version").notNull().default(1),
    consentAt: ts("consent_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    changedAt: ts("changed_at").notNull().defaultNow()
  },
  (t) => [
    check("ziwei_person_relation_check", inList(t.relation, ZIWEI_RELATIONS)),
    check("ziwei_person_label_check", sql`octet_length(${t.label}) between 29 and 512`),
    check("ziwei_person_sealed_check", sql`octet_length(${t.sealed}) between 29 and 16384`),
    check("ziwei_person_engine_check", sql`char_length(${t.engine}) <= 80`),
    check("ziwei_person_key_version_check", sql`${t.keyVersion} >= 1`),
    index("ziwei_person_user_idx").on(t.userId, t.createdAt)
  ]
);

/** When each kept chart was added: the 30-day add limit counts these, so deleting one doesn't hand back an add. */
export const ziweiPersonAdd = pgTable(
  "ziwei_person_add",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    at: ts("at").notNull().defaultNow()
  },
  (t) => [index("ziwei_person_add_user_at_idx").on(t.userId, t.at)]
);

/* ---------- Numbers (spec 2026-12-09-numbers §9) ---------- */

/**
 * A person's Numbers details (date of birth, "calculate as", Expression number, Cantonese sounds on/off), sealed with
 * AES-GCM under the NUMBERS_DATA_KEY secret (12-byte IV first, then the ciphertext; the user id is bound in as extra
 * data). Separate from the Zi Wei profile (owner, 9 Dec). Turning Numbers off empties `sealed` but keeps the dates,
 * so deleting and saving again can't get round the change limit.
 */
export const numbersProfile = pgTable(
  "numbers_profile",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    sealed: bytea("sealed"),
    keyVersion: smallint("key_version").notNull().default(1),
    /** The first save: changes are free for 24 hours after it. */
    savedAt: ts("saved_at").notNull().defaultNow(),
    /** The last save or change: after the first day, the next change is 30 days after this. */
    changedAt: ts("changed_at").notNull().defaultNow(),
    changeCount: integer("change_count").notNull().default(0)
  },
  (t) => [
    check("numbers_profile_sealed_check", sql`${t.sealed} is null or octet_length(${t.sealed}) between 29 and 1024`),
    check("numbers_profile_key_version_check", sql`${t.keyVersion} >= 1`)
  ]
);

export const PASS_STATUSES = ["awaiting_payment", "expired", "paid", "refunding", "refunded"] as const;

/**
 * A Daily pass (Numbers plan, 9 Dec): 14 or 30 days, one payment, no renewal. One pass opens Numbers and, from Zi Wei
 * Part C, the Zi Wei daily insight. `starts_on` / `ends_on` are the person's local dates, set when Stripe says it's
 * paid; a pass bought while another runs starts the day after it ends. Refunded passes open nothing.
 */
export const dailyPass = pgTable(
  "daily_pass",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    days: smallint("days").notNull(),
    status: text("status", { enum: PASS_STATUSES }).notNull().default("awaiting_payment"),
    currency: text("currency", { enum: CURRENCIES }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    stripeMode: text("stripe_mode", { enum: STRIPE_MODES }).notNull(),
    stripeSessionId: text("stripe_session_id").unique(),
    paymentIntent: text("payment_intent"),
    refundId: text("refund_id"),
    timeZone: text("time_zone").notNull(),
    startsOn: date("starts_on", { mode: "string" }),
    endsOn: date("ends_on", { mode: "string" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    paidAt: ts("paid_at"),
    refundedAt: ts("refunded_at")
  },
  (t) => [
    check("daily_pass_days_check", sql`${t.days} in (14, 30)`),
    check("daily_pass_status_check", inList(t.status, PASS_STATUSES)),
    check("daily_pass_currency_check", inList(t.currency, CURRENCIES)),
    check("daily_pass_stripe_mode_check", inList(t.stripeMode, STRIPE_MODES)),
    check("daily_pass_amount_check", sql`${t.amountMinor} >= 1`),
    check("daily_pass_dates_check", sql`(${t.startsOn} is null) = (${t.endsOn} is null) and (${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn})`),
    index("daily_pass_user_ends_idx").on(t.userId, t.endsOn),
    index("daily_pass_payment_intent_idx").on(t.paymentIntent)
  ]
);

/**
 * Zi Wei entries in the Journal (Part C3): the free monthly reading (saved once per lunar month) and daily insights the
 * person chose to save. Keys only (palaces and stars); the words come from the library when the entry is shown.
 */
export const ziweiEntry = pgTable(
  "ziwei_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["month", "day"] }).notNull(),
    /** The lunar month ("2026-11", a leap month "2023-02L") or the day ("2026-12-10"). One entry per period. */
    period: text("period").notNull(),
    /** Where it sits in the Journal: the lunar month's first day, or the day itself. */
    localDay: date("local_day", { mode: "string" }).notNull(),
    data: jsonb("data").notNull(),
    createdAt: ts("created_at").notNull().defaultNow()
  },
  (t) => [
    check("ziwei_entry_kind_check", sql`${t.kind} in ('month', 'day')`),
    check("ziwei_entry_period_check", sql`(${t.kind} = 'month' and ${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])L?$') or (${t.kind} = 'day' and ${t.period} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')`),
    check("ziwei_entry_data_check", sql`octet_length(${t.data}::text) <= 1000`),
    uniqueIndex("ziwei_entry_period_uq").on(t.userId, t.kind, t.period),
    index("ziwei_entry_user_created_idx").on(t.userId, t.createdAt)
  ]
);

/**
 * A pass holder's numbers for one local day (Numbers Part B2): the whole result, sealed with NUMBERS_DATA_KEY (it
 * holds birth-derived numbers; the user id and date are bound in as extra data). Written the first time the day is
 * opened and read back after, so a day's numbers never change mid-day. Kept 90 days; deleted when Numbers is turned off.
 */
export const numberDay = pgTable(
  "number_day",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    localDate: date("local_date", { mode: "string" }).notNull(),
    algoVersion: text("algo_version").notNull(),
    sealed: bytea("sealed").notNull(),
    createdAt: ts("created_at").notNull().defaultNow()
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] }), check("number_day_sealed_check", sql`octet_length(${t.sealed}) between 29 and 65536`)]
);

/**
 * "Feels right" / "Not for me" marks on Numbers picks (16 Dec): one sealed row per person (NUMBERS_DATA_KEY, AAD
 * `numbers_taste:<uid>`), the last 90 days of marks. They shape the person's lists from the next day; never staff-visible.
 */
export const numbersTaste = pgTable(
  "numbers_taste",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    sealed: bytea("sealed").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow()
  },
  (t) => [check("numbers_taste_sealed_check", sql`octet_length(${t.sealed}) between 29 and 65536`)]
);

/**
 * One small record per person per day they open Numbers (owner, 20 Dec): that day's pattern numbers, which reached
 * the top 5 and how the person marked them. Sealed (NUMBERS_DATA_KEY, AAD `numbers_record:<uid>:<date>`), kept 2 years.
 */
export const numbersRecord = pgTable(
  "numbers_record",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    localDate: date("local_date", { mode: "string" }).notNull(),
    sealed: bytea("sealed").notNull()
  },
  (t) => [primaryKey({ columns: [t.userId, t.localDate] }), check("numbers_record_sealed_check", sql`octet_length(${t.sealed}) between 29 and 4096`)]
);

/**
 * How the pattern methods land, across everyone, per week (Monday of the person's local date): how often a method's
 * number reached a top 5, and the Feels right / Not for me marks on them. Counts only: no people, no numbers.
 */
export const numbersMethodWeek = pgTable(
  "numbers_method_week",
  {
    weekStart: date("week_start", { mode: "string" }).notNull(),
    method: text("method").notNull(),
    shown: integer("shown").notNull().default(0),
    yes: integer("yes").notNull().default(0),
    no: integer("no").notNull().default(0)
  },
  (t) => [primaryKey({ columns: [t.weekStart, t.method] }), check("numbers_method_week_method_check", sql`${t.method} in ('triangle12', 'mirror', 'complement', 'triangleHeart')`)]
);

/**
 * Numbers points per layer (Part B3), owner-edited in the portal. Versions 1, 2, 3…; `published_at` empty is the draft
 * (at most one). Published versions never change. A day uses the latest version published before that day began in
 * the person's time zone; with none, the engine's own defaults ("w0").
 */
export const numbersWeights = pgTable(
  "numbers_weights",
  {
    version: integer("version").primaryKey(),
    personal: jsonb("personal").notNull(),
    date: jsonb("date").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    publishedAt: ts("published_at"),
    publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" })
  },
  (t) => [
    check("numbers_weights_version_check", sql`${t.version} >= 1`),
    check("numbers_weights_size_check", sql`octet_length(${t.personal}::text) <= 2000 and octet_length(${t.date}::text) <= 2000`),
    uniqueIndex("numbers_weights_one_draft_uq").on(sql`(true)`).where(sql`${t.publishedAt} is null`),
    index("numbers_weights_published_idx").on(t.publishedAt)
  ]
);

/**
 * Superior Niko (app.midnightpoetry.studio), linked by the person themselves: a short code, used once within ten
 * minutes, swapped for a token that can only ask the few questions in astro-api's routes/niko.ts. Both are kept as
 * hashes. `hour` and `asked` count its questions.
 */
export const nikoLink = pgTable("niko_link", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").unique(),
  codeExpiresAt: ts("code_expires_at"),
  tokenHash: text("token_hash").unique(),
  linkedAt: ts("linked_at"),
  hour: ts("hour"),
  asked: integer("asked").notNull().default(0)
});
