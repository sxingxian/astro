import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

// Plan 5 Part 4a: languages (migration 0017).

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-zh', 'Z', 'z@example.com', true)`;
});
afterAll(async () => {
  await sql.end();
});

describe("languages", () => {
  it("gives everyone English until they choose, and only English or Chinese", async () => {
    const [u] = await sql<{ locale: string }[]>`select locale from "user" where id = 'u-zh'`;
    expect(u!.locale).toBe("en");
    await sql`update "user" set locale = 'zh' where id = 'u-zh'`;
    await expect(sql`update "user" set locale = 'fr' where id = 'u-zh'`).rejects.toThrow(/user_locale_check/);
  });

  it("keeps drafts per key and language", async () => {
    await sql`insert into text_override (key, kind, value) values ('app.today.title', 'app', 'Today')`;
    await sql`insert into text_override (key, locale, kind, value) values ('app.today.title', 'zh', 'app', '今天')`;
    await expect(sql`insert into text_override (key, locale, kind, value) values ('app.today.title', 'zh', 'app', '今日')`).rejects.toThrow(/text_override_key_locale_pk/);
    await expect(sql`insert into text_override (key, locale, kind, value) values ('app.x', 'fr', 'app', 'x')`).rejects.toThrow(/text_override_locale_check/);
    const rows = await sql<{ locale: string }[]>`select locale from text_override where key = 'app.today.title' order by locale`;
    expect(rows.map((r) => r.locale)).toEqual(["en", "zh"]);
  });

  it("keeps published versions and previews per language", async () => {
    await sql`insert into text_version (kind, snapshot) values ('app', '{}')`;
    await sql`insert into text_version (kind, locale, snapshot) values ('app', 'zh', '{}')`;
    const v = await sql<{ locale: string }[]>`select locale from text_version order by id`;
    expect(v.map((r) => r.locale)).toEqual(["en", "zh"]);
    await sql`insert into text_preview (id, kind, locale, snapshot, expires_at) values ('p-zh', 'app', 'zh', '{}', now() + interval '1 hour')`;
    await expect(sql`insert into text_preview (id, kind, locale, snapshot, expires_at) values ('p-fr', 'app', 'fr', '{}', now())`).rejects.toThrow(/text_preview_locale_check/);
  });

  it("lets readers read in English, Chinese or both", async () => {
    await sql`insert into reader_profile (user_id) values ('u-zh')`;
    const [p] = await sql<{ languages: string[] }[]>`select languages from reader_profile where user_id = 'u-zh'`;
    expect(p!.languages).toEqual(["en"]);
    await sql`update reader_profile set languages = '{en,zh}' where user_id = 'u-zh'`;
    await expect(sql`update reader_profile set languages = '{}' where user_id = 'u-zh'`).rejects.toThrow(/reader_profile_languages_check/);
    await expect(sql`update reader_profile set languages = '{fr}' where user_id = 'u-zh'`).rejects.toThrow(/reader_profile_languages_check/);
  });

  it("remembers the language a paid reading was bought in", async () => {
    const [r] = await sql<{ locale: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, locale)
      values ('u-zh', 'ai', 'one', '问题', 'sgd', 700, 'ready', 'UTC', '2026-12-01', 'zh') returning locale`;
    expect(r!.locale).toBe("zh");
  });

  it("lets the app change a person's language and a reader's languages", async () => {
    const grants = await sql<{ table_name: string; column_name: string }[]>`
      select table_name, column_name from information_schema.column_privileges
      where grantee = 'astro_web' and privilege_type = 'UPDATE' and ((table_name = 'user' and column_name = 'locale') or (table_name = 'reader_profile' and column_name = 'languages'))`;
    expect(grants.map((g) => `${g.table_name}.${g.column_name}`).sort()).toEqual(["reader_profile.languages", "user.locale"]);
  });
});
