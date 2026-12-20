import { eq, inArray, schema, type AnyDb, type Db } from "@astro/db";
import { z } from "zod";
import { HttpError } from "./http";
import { can, type Action, type Role } from "./roles";

const httpsUrl = z.url({ protocol: /^https$/ }).max(300);

/** Every setting the portal can change: its rules, its default, and the action needed to change it. */
export const SETTINGS = {
  reversal_rate: { schema: z.number().min(0).max(1), default: 0.3, action: "settings.edit" },
  guest_daily_cap: { schema: z.number().int().min(1).max(20), default: 3, action: "settings.edit" },
  maintenance_mode: { schema: z.boolean(), default: false, action: "settings.edit" },
  contact_email: { schema: z.union([z.literal(""), z.email().max(254)]), default: "", action: "settings.edit" },
  social_links: { schema: z.array(httpsUrl).max(6), default: [] as string[], action: "settings.edit" },
  disclaimer_note: { schema: z.string().trim().max(500), default: "For reflection and entertainment. Readings are not a substitute for medical, legal or financial advice.", action: "settings.edit" },
  ai_daily_cap_usd: { schema: z.number().min(0).max(1000), default: 20, action: "ai.edit" },
  ai_per_person_per_day: { schema: z.number().int().min(0).max(50), default: 5, action: "ai.edit" },
  ai_max_tokens: { schema: z.number().int().min(100).max(4000), default: 1200, action: "ai.edit" },
  ai_temperature: { schema: z.number().min(0).max(1), default: 0.7, action: "ai.edit" },
  ai_timeout_seconds: { schema: z.union([z.literal(30), z.literal(45), z.literal(60)]), default: 30, action: "ai.edit" },
  // Paid readings (plan 4 part 2a): off sale until the owner turns them on in Pricing.
  ai_reading_on_sale: { schema: z.boolean(), default: false, action: "pricing.edit" },
  // Zi Wei AI readings (Part C2): decade, year or a question, read from the person's chart. Off: none sold.
  ziwei_ai_on_sale: { schema: z.boolean(), default: false, action: "pricing.edit" },
  // Zi Wei reader readings (Part D2): the same three, read by an approved Zi Wei reader; their own deadline (a chart takes longer).
  ziwei_reader_on_sale: { schema: z.boolean(), default: false, action: "pricing.edit" },
  ziwei_reader_deadline_hours: { schema: z.number().int().min(24).max(168), default: 72, action: "pricing.edit" },
  reader_reading_on_sale: { schema: z.boolean(), default: false, action: "pricing.edit" },
  // Which Stripe keys and prices sell readings. In test mode only staff can buy (test cards would make them free).
  stripe_mode: { schema: z.enum(["test", "live"]), default: "test", action: "pricing.edit" },
  // Real readers (plan 4 part 2b): timing, the reader's share and a per-person daily limit are the owner's.
  reader_accept_hours: { schema: z.number().int().min(1).max(72), default: 12, action: "pricing.edit" },
  reader_hold_hours: { schema: z.number().int().min(1).max(72), default: 24, action: "pricing.edit" },
  reader_deadline_hours: { schema: z.number().int().min(12).max(168), default: 48, action: "pricing.edit" },
  follow_up_days: { schema: z.number().int().min(1).max(30), default: 7, action: "pricing.edit" },
  reader_share_percent: { schema: z.number().int().min(0).max(100), default: 60, action: "pricing.edit" },
  reader_per_person_per_day: { schema: z.number().int().min(0).max(50), default: 5, action: "pricing.edit" },
  /** Paid AI readings of own-deck draws per person per local day (Plan 5 Part 1); separate from Ask's limit. */
  // Plan 5 Part 3: "Challenge this reading" (once per AI reading) and comments on reader reviews.
  challenge_mode: { schema: z.enum(["off", "free", "paid"]), default: "free", action: "pricing.edit" },
  review_comments_on: { schema: z.boolean(), default: true, action: "reviews.comments" },
  own_ai_per_person_per_day: { schema: z.number().int().min(0).max(50), default: 10, action: "pricing.edit" },
  // Plan 5 Part 4b: each seasonal spread can be switched off; drawn ones stay in Journals.
  season_lny: { schema: z.boolean(), default: true, action: "settings.edit" },
  season_mid_autumn: { schema: z.boolean(), default: true, action: "settings.edit" },
  season_new_year: { schema: z.boolean(), default: true, action: "settings.edit" },
  season_birthday: { schema: z.boolean(), default: true, action: "settings.edit" },
  // Astro Marseille (Part B): lets people choose it for their sealed draws. Off: everyone draws the Astro deck.
  astro_marseille: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Guidance card (9 Dec): offers the Theme / Advice / None choice and the Ask row. Off: no new guidance cards.
  guidance_cards: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Three ways to read (20 Dec): Oracle readings on their own (card of the day, Oracle three). Off: no Oracle choice; started readings stay.
  oracle_readings: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Telegram readings through Metadosi's bots (9 Dec). Off: the partner's calls are refused; "forget me" still works.
  telegram_partner_on: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Zi Wei Dou Shu (Part B): shows the Chart tab and lets people save a chart. Off: no Chart tab; saved charts stay.
  ziwei_enabled: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Numbers (numerology and feng shui, Part A): shows the Numbers tab. Off: no tab; saved details stay.
  numbers_enabled: { schema: z.boolean(), default: false, action: "settings.edit" },
  // Business details shown in the legal pages. Legal pages can't be published while any is empty.
  business_name: { schema: z.string().trim().max(120), default: "", action: "business.edit" },
  business_uen: { schema: z.string().trim().max(20), default: "", action: "business.edit" },
  business_address: { schema: z.string().trim().max(200), default: "", action: "business.edit" },
  dpo_name: { schema: z.string().trim().max(80), default: "", action: "business.edit" },
  dpo_email: { schema: z.union([z.literal(""), z.email().max(254)]), default: "", action: "business.edit" }
} as const satisfies Record<string, { schema: z.ZodType; default: unknown; action: Action }>;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]["schema"]>;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function parseSetting<K extends SettingKey>(key: K, value: unknown) {
  return SETTINGS[key].schema.safeParse(value) as z.ZodSafeParseResult<SettingValue<K>>;
}

/** A stored value if it's still valid, otherwise the default. Never throws on bad data. */
export async function getSetting<K extends SettingKey>(db: Pick<AnyDb, "select">, key: K): Promise<SettingValue<K>> {
  const [row] = await db.select({ value: schema.appSetting.value }).from(schema.appSetting).where(eq(schema.appSetting.key, key)).limit(1);
  const parsed = row ? parseSetting(key, row.value) : null;
  return parsed?.success ? parsed.data : (SETTINGS[key].default as SettingValue<K>);
}

/** Several settings in one query, each falling back to its default. */
export async function getSettings<K extends SettingKey>(db: Pick<AnyDb, "select">, keys: readonly K[]): Promise<{ [P in K]: SettingValue<P> }> {
  const rows = await db.select().from(schema.appSetting).where(inArray(schema.appSetting.key, keys as unknown as string[]));
  const out = {} as { [P in K]: SettingValue<P> };
  for (const k of keys) {
    const parsed = parseSetting(k, rows.find((r) => r.key === k)?.value);
    out[k] = (parsed.success ? parsed.data : SETTINGS[k].default) as SettingValue<typeof k>;
  }
  return out;
}

/**
 * Checks the person may change it, validates and stores one setting. The caller writes the audit entry with the
 * returned before and after values (@astro/server has no secret for the IP hash).
 */
export async function setSetting<K extends SettingKey>(db: Db, actor: { role: Role }, key: K, value: unknown): Promise<{ from: SettingValue<K>; to: SettingValue<K> }> {
  if (!can(actor.role, SETTINGS[key].action)) throw new HttpError(403, "forbidden");
  const parsed = parseSetting(key, value);
  if (!parsed.success) throw new SettingInvalid(key);
  const from = await getSetting(db, key);
  await db.insert(schema.appSetting).values({ key, value: parsed.data }).onConflictDoUpdate({ target: schema.appSetting.key, set: { value: parsed.data } });
  return { from, to: parsed.data };
}

export class SettingInvalid extends HttpError {
  constructor(readonly key: SettingKey) {
    super(400, `invalid_${key}`);
  }
}
