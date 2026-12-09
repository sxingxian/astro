ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_currency_check";--> statement-breakpoint
ALTER TABLE "paid_reading" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "partner_subject" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "partner_charge" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "partner_told_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "paid_reading_partner_idx" ON "paid_reading" USING btree ("partner_subject","created_at") WHERE "paid_reading"."partner_subject" is not null;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_partner_charge_unique" UNIQUE("partner_charge");--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_owner_check" CHECK (num_nonnulls("paid_reading"."user_id", "paid_reading"."partner_subject") = 1);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_partner_check" CHECK ("paid_reading"."partner_subject" is null or ("paid_reading"."partner_subject" ~ '^[a-z]{2,16}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and "paid_reading"."kind" = 'ai' and "paid_reading"."currency" = 'xtr' and not "paid_reading"."held" and char_length("paid_reading"."partner_charge") between 1 and 255));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_xtr_check" CHECK ("paid_reading"."currency" <> 'xtr' or "paid_reading"."partner_subject" is not null);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_currency_check" CHECK ("paid_reading"."currency" in ('sgd', 'usd', 'xtr'));