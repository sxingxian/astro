CREATE TABLE "reader_earning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reading_id" uuid,
	"reader_id" text,
	"currency" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"kind" text NOT NULL,
	"month" date NOT NULL,
	"payout_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_earning_kind_check" CHECK ("reader_earning"."kind" in ('earned', 'reversed')),
	CONSTRAINT "reader_earning_currency_check" CHECK ("reader_earning"."currency" in ('sgd', 'usd'))
);
--> statement-breakpoint
CREATE TABLE "reader_payout" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reader_id" text,
	"currency" text NOT NULL,
	"month" date NOT NULL,
	"total_minor" integer NOT NULL,
	"note" text,
	"paid_by" text,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_payout_currency_check" CHECK ("reader_payout"."currency" in ('sgd', 'usd')),
	CONSTRAINT "reader_payout_note_check" CHECK ("reader_payout"."note" is null or char_length("reader_payout"."note") <= 200)
);
--> statement-breakpoint
CREATE TABLE "reader_profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"display_name" text,
	"bio" text,
	"focus" text[] DEFAULT '{}'::text[] NOT NULL,
	"pending_display_name" text,
	"pending_bio" text,
	"pending_focus" text[],
	"approved_at" timestamp with time zone,
	"approved_by" text,
	"taking_requests" boolean DEFAULT false NOT NULL,
	"check_default" boolean DEFAULT true NOT NULL,
	"check_locked" boolean DEFAULT true NOT NULL,
	"digest_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_profile_display_name_check" CHECK ("reader_profile"."display_name" is null or char_length("reader_profile"."display_name") between 2 and 40),
	CONSTRAINT "reader_profile_bio_check" CHECK ("reader_profile"."bio" is null or char_length("reader_profile"."bio") <= 300),
	CONSTRAINT "reader_profile_pending_name_check" CHECK ("reader_profile"."pending_display_name" is null or char_length("reader_profile"."pending_display_name") between 2 and 40),
	CONSTRAINT "reader_profile_pending_bio_check" CHECK ("reader_profile"."pending_bio" is null or char_length("reader_profile"."pending_bio") <= 300)
);
--> statement-breakpoint
ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_status_check";--> statement-breakpoint
ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_step_check";--> statement-breakpoint
ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_refund_reason_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "source" text DEFAULT 'sealed' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "chosen_reader_id" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "reader_id" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "picked_by" text DEFAULT 'person' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "offer_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "hold_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "hold_warned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "deadline_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "follow_up_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "misses" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "reply" jsonb;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "reply_draft" jsonb;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "reply_checked" boolean;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "check_notes" jsonb;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "follow_up_question" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "follow_up_answer" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "follow_up_draft" text;--> statement-breakpoint
ALTER TABLE "reader_earning" ADD CONSTRAINT "reader_earning_reading_id_paid_reading_id_fk" FOREIGN KEY ("reading_id") REFERENCES "public"."paid_reading"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_earning" ADD CONSTRAINT "reader_earning_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_earning" ADD CONSTRAINT "reader_earning_payout_id_reader_payout_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."reader_payout"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_payout" ADD CONSTRAINT "reader_payout_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_payout" ADD CONSTRAINT "reader_payout_paid_by_user_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD CONSTRAINT "reader_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD CONSTRAINT "reader_profile_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reader_earning_reading_kind_uq" ON "reader_earning" USING btree ("reading_id","kind");--> statement-breakpoint
CREATE INDEX "reader_earning_reader_month_idx" ON "reader_earning" USING btree ("reader_id","month");--> statement-breakpoint
CREATE UNIQUE INDEX "reader_payout_reader_month_uq" ON "reader_payout" USING btree ("reader_id","currency","month");--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_chosen_reader_id_user_id_fk" FOREIGN KEY ("chosen_reader_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paid_reading_kind_status_idx" ON "paid_reading" USING btree ("kind","status","created_at");--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_source_check" CHECK ("draw_session"."source" in ('sealed', 'reader_deck'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_picked_by_check" CHECK ("paid_reading"."picked_by" in ('person', 'reader'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_follow_up_question_check" CHECK ("paid_reading"."follow_up_question" is null or char_length("paid_reading"."follow_up_question") between 1 and 500);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_follow_up_answer_check" CHECK ("paid_reading"."follow_up_answer" is null or char_length("paid_reading"."follow_up_answer") between 1 and 2000);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_status_check" CHECK ("paid_reading"."status" in ('awaiting_payment', 'expired', 'picking', 'writing', 'ready', 'refunding', 'refunded', 'offered', 'queued', 'claimed', 'reader_picking', 'checking', 'follow_up', 'answered'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_step_check" CHECK ("paid_reading"."step" is null or "paid_reading"."step" in ('write', 'check_1', 'check_2', 'revise', 'screen_1', 'screen_2'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_refund_reason_check" CHECK ("paid_reading"."refund_reason" is null or "paid_reading"."refund_reason" in ('checks_failed', 'no_service', 'unsafe_question', 'stuck', 'amount_mismatch', 'manual', 'no_reader', 'cancelled'));--> statement-breakpoint
-- The app works reader readings, profiles and earnings; only the portal records payouts.
-- The portal sees a reader reading's status, timing, reader and amount, never its question, reply or follow-up.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    REVOKE ALL ON reader_profile, reader_earning, reader_payout FROM astro_web;
    GRANT SELECT, INSERT, UPDATE ON reader_profile TO astro_web;
    GRANT SELECT, INSERT ON reader_earning TO astro_web;
    GRANT SELECT ON reader_payout TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (draw_session_id, chosen_reader_id, reader_id, picked_by, offer_until, hold_until, deadline_at, delivered_at, follow_up_until, misses, reply_checked) ON paid_reading TO astro_admin;
    GRANT UPDATE (reader_id, hold_until, offer_until, hold_warned_at) ON paid_reading TO astro_admin;
    GRANT SELECT, UPDATE ON reader_profile TO astro_admin;
    GRANT SELECT, UPDATE (payout_id) ON reader_earning TO astro_admin;
    GRANT SELECT, INSERT ON reader_payout TO astro_admin;
    GRANT SELECT (id, source) ON draw_session TO astro_admin;
  END IF;
END
$$;
--> statement-breakpoint
-- A reader leaving (giving up the role, removed in the portal, or deleting their account): their requests go back
-- to readers at once, with no miss counted. Before delivery: an offer or a held request returns to the queue (their
-- draft dropped). After delivery: a follow-up opens to any reader. One function, so the portal's login can release
-- requests without being able to read or write what's in them.
CREATE OR REPLACE FUNCTION release_reader_requests(p_reader_id text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  n integer := 0;
  m integer;
BEGIN
  UPDATE paid_reading SET status = 'queued', offer_until = NULL, progress_at = now()
    WHERE kind = 'reader' AND status = 'offered' AND chosen_reader_id = p_reader_id AND reader_id IS NULL;
  GET DIAGNOSTICS m = ROW_COUNT; n := n + m;
  UPDATE paid_reading SET status = 'queued', reader_id = NULL, hold_until = NULL, hold_warned_at = NULL, reply_draft = NULL,
      check_notes = NULL, step = NULL, tries = 0, progress_at = now()
    WHERE kind = 'reader' AND reader_id = p_reader_id AND (status IN ('claimed', 'reader_picking') OR (status = 'checking' AND reply IS NULL));
  GET DIAGNOSTICS m = ROW_COUNT; n := n + m;
  UPDATE paid_reading SET status = 'follow_up', reader_id = NULL, hold_warned_at = NULL, follow_up_draft = NULL,
      check_notes = NULL, step = NULL, tries = 0, progress_at = now()
    WHERE kind = 'reader' AND reader_id = p_reader_id AND (status = 'follow_up' OR (status = 'checking' AND reply IS NOT NULL));
  GET DIAGNOSTICS m = ROW_COUNT; n := n + m;
  RETURN n;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION give_up_reader_role(p_user_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE reader_role SET revoked_at = now() WHERE user_id = p_user_id AND revoked_at IS NULL;
  PERFORM release_reader_requests(p_user_id);
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION release_reader_requests(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION give_up_reader_role(text) FROM PUBLIC;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT EXECUTE ON FUNCTION release_reader_requests(text), give_up_reader_role(text) TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT EXECUTE ON FUNCTION release_reader_requests(text) TO astro_admin;
  END IF;
END
$$;
