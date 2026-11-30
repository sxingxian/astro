-- Plan 5 Part 2: a person can delete one free reading. Its cards, note and check-in go; an empty marker (day, spread,
-- status 'deleted') stays so the once-a-day unique index keeps today's free draw used.
-- daily_count keeps day totals of things Astro doesn't otherwise store (share images, data downloads, deletions):
-- a day, a name and a number, never a person.
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_status_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_status_check" CHECK ("draw_session"."status" in ('picking', 'complete', 'deleted'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "daily_count" (
	"day" date NOT NULL,
	"name" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_count_day_name_pk" PRIMARY KEY("day","name"),
	CONSTRAINT "daily_count_name_check" CHECK ("daily_count"."name" in ('share_image', 'data_download', 'reading_deleted'))
);--> statement-breakpoint
-- The app writes day totals (default privileges from 0001); the portal reads them, and the kind and day of readings
-- for its counts. Never guest_hash or the cards.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT ON daily_count TO astro_admin;
    GRANT SELECT (kind, local_day) ON draw_session TO astro_admin;
  END IF;
END $$;
