-- Plan 5 Part 4a: Simplified Chinese.
-- user.locale: the language a person uses Astro in ('en' or 'zh'), chosen at sign-up from the browser and changed in
-- Account. Text drafts, previews and published versions are per language; every existing row is English. Readers say
-- which languages they read in. A paid reading keeps the language it was bought in, so its AI reading (and any
-- challenge of it) is written in that language even if the person switches later.
ALTER TABLE "user" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_locale_check" CHECK ("user"."locale" in ('en', 'zh'));--> statement-breakpoint
ALTER TABLE "text_override" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "text_override" ADD CONSTRAINT "text_override_locale_check" CHECK ("text_override"."locale" in ('en', 'zh'));--> statement-breakpoint
ALTER TABLE "text_override" DROP CONSTRAINT "text_override_pkey";--> statement-breakpoint
ALTER TABLE "text_override" ADD CONSTRAINT "text_override_key_locale_pk" PRIMARY KEY("key","locale");--> statement-breakpoint
ALTER TABLE "text_version" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "text_version" ADD CONSTRAINT "text_version_locale_check" CHECK ("text_version"."locale" in ('en', 'zh'));--> statement-breakpoint
CREATE INDEX "text_version_kind_locale_idx" ON "text_version" USING btree ("kind","locale","id");--> statement-breakpoint
ALTER TABLE "text_preview" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "text_preview" ADD CONSTRAINT "text_preview_locale_check" CHECK ("text_preview"."locale" in ('en', 'zh'));--> statement-breakpoint
ALTER TABLE "reader_profile" ADD COLUMN "languages" text[] DEFAULT '{en}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD CONSTRAINT "reader_profile_languages_check" CHECK (cardinality("reader_profile"."languages") between 1 and 2 and "reader_profile"."languages" <@ array['en', 'zh']::text[]);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_locale_check" CHECK ("paid_reading"."locale" in ('en', 'zh'));
