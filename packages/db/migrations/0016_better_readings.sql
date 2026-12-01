-- Plan 5 Part 3: "Challenge this reading" and reviews of real readers.
-- reading_challenge: at most one per AI reading (its primary key is the reading's id). It runs the same writer and two
-- checkers as the reading and, when the portal charges for it, carries its own Stripe payment.
-- reader_review: at most one per reader reading, from the person who received it. The portal can moderate comments
-- but never sees who wrote a review. `ref` is what the reader's Desk uses to report one, so the Desk never learns which
-- reading (and so which person) a review came from.
ALTER TABLE "price" DROP CONSTRAINT "price_product_check";--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_product_check" CHECK ("price"."product" in ('ai_reading', 'reader_reading', 'challenge'));--> statement-breakpoint
CREATE TABLE "reading_challenge" (
	"paid_reading_id" uuid PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"step" text,
	"tries" smallint DEFAULT 0 NOT NULL,
	"revised" boolean DEFAULT false NOT NULL,
	"attempts" smallint DEFAULT 1 NOT NULL,
	"services" jsonb,
	"draft" jsonb,
	"checks" jsonb,
	"failed_at" timestamp with time zone,
	"amount_minor" integer,
	"currency" text,
	"stripe_mode" text,
	"stripe_session_id" text,
	"payment_intent" text,
	"refund_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"progress_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reading_challenge_stripe_session_id_unique" UNIQUE("stripe_session_id"),
	CONSTRAINT "reading_challenge_status_check" CHECK ("reading_challenge"."status" in ('awaiting_payment', 'writing', 'ready', 'failed', 'refunding', 'refunded', 'expired')),
	CONSTRAINT "reading_challenge_step_check" CHECK ("reading_challenge"."step" is null or "reading_challenge"."step" in ('write', 'check_1', 'check_2', 'revise'))
);--> statement-breakpoint
CREATE TABLE "reader_review" (
	"paid_reading_id" uuid PRIMARY KEY NOT NULL,
	"ref" uuid DEFAULT gen_random_uuid() NOT NULL,
	"reader_id" text NOT NULL,
	"user_id" text NOT NULL,
	"stars" smallint NOT NULL,
	"comment" text,
	"comment_status" text DEFAULT 'shown' NOT NULL,
	"report_note" text,
	"reported_at" timestamp with time zone,
	"removed_by" text,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_review_ref_unique" UNIQUE("ref"),
	CONSTRAINT "reader_review_stars_check" CHECK ("reader_review"."stars" between 1 and 5),
	CONSTRAINT "reader_review_comment_check" CHECK ("reader_review"."comment" is null or char_length("reader_review"."comment") between 1 and 280),
	CONSTRAINT "reader_review_comment_status_check" CHECK ("reader_review"."comment_status" in ('shown', 'removed')),
	CONSTRAINT "reader_review_report_note_check" CHECK ("reader_review"."report_note" is null or char_length("reader_review"."report_note") <= 180)
);--> statement-breakpoint
ALTER TABLE "reading_challenge" ADD CONSTRAINT "reading_challenge_paid_reading_id_paid_reading_id_fk" FOREIGN KEY ("paid_reading_id") REFERENCES "public"."paid_reading"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_review" ADD CONSTRAINT "reader_review_paid_reading_id_paid_reading_id_fk" FOREIGN KEY ("paid_reading_id") REFERENCES "public"."paid_reading"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_review" ADD CONSTRAINT "reader_review_reader_id_user_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_review" ADD CONSTRAINT "reader_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_review" ADD CONSTRAINT "reader_review_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reader_review_reader_idx" ON "reader_review" USING btree ("reader_id","created_at");--> statement-breakpoint
CREATE INDEX "reading_challenge_status_idx" ON "reading_challenge" USING btree ("status","progress_at");--> statement-breakpoint
-- The portal: challenge status and money for orders; reviews without who wrote them, and only the moderation columns
-- may change.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (paid_reading_id, status, amount_minor, currency, paid_at) ON reading_challenge TO astro_admin;
    GRANT SELECT (paid_reading_id, reader_id, stars, comment, comment_status, report_note, reported_at, removed_by, removed_at, created_at) ON reader_review TO astro_admin;
    GRANT UPDATE (comment_status, removed_by, removed_at) ON reader_review TO astro_admin;
  END IF;
END $$;
