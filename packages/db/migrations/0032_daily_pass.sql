CREATE TABLE "daily_pass" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"days" smallint NOT NULL,
	"status" text DEFAULT 'awaiting_payment' NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"stripe_mode" text NOT NULL,
	"stripe_session_id" text,
	"payment_intent" text,
	"refund_id" text,
	"time_zone" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	CONSTRAINT "daily_pass_stripe_session_id_unique" UNIQUE("stripe_session_id"),
	CONSTRAINT "daily_pass_days_check" CHECK ("daily_pass"."days" in (14, 30)),
	CONSTRAINT "daily_pass_status_check" CHECK ("daily_pass"."status" in ('awaiting_payment', 'expired', 'paid', 'refunding', 'refunded')),
	CONSTRAINT "daily_pass_currency_check" CHECK ("daily_pass"."currency" in ('sgd', 'usd')),
	CONSTRAINT "daily_pass_stripe_mode_check" CHECK ("daily_pass"."stripe_mode" in ('test', 'live')),
	CONSTRAINT "daily_pass_amount_check" CHECK ("daily_pass"."amount_minor" >= 1),
	CONSTRAINT "daily_pass_dates_check" CHECK (("daily_pass"."starts_on" is null) = ("daily_pass"."ends_on" is null) and ("daily_pass"."ends_on" is null or "daily_pass"."ends_on" >= "daily_pass"."starts_on"))
);
--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_product_check";--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_spread_check";--> statement-breakpoint
ALTER TABLE "daily_pass" ADD CONSTRAINT "daily_pass_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "daily_pass_user_ends_idx" ON "daily_pass" USING btree ("user_id","ends_on");--> statement-breakpoint
CREATE INDEX "daily_pass_payment_intent_idx" ON "daily_pass" USING btree ("payment_intent");--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_product_check" CHECK ("price"."product" in ('ai_reading', 'reader_reading', 'challenge', 'daily_pass'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_spread_check" CHECK ("price"."spread" in ('one', 'three', 'd14', 'd30'));