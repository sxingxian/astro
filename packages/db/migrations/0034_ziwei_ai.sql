ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_spread_check";--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_product_check";--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_spread_check";--> statement-breakpoint
ALTER TABLE "paid_reading" ALTER COLUMN "spread" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "service" text DEFAULT 'tarot' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "ziwei_scope" text;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "ziwei_sealed" "bytea";--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_service_check" CHECK ("paid_reading"."service" in ('tarot', 'ziwei') and ("paid_reading"."service" = 'tarot') = ("paid_reading"."spread" is not null) and ("paid_reading"."service" = 'ziwei') = ("paid_reading"."ziwei_scope" is not null) and ("paid_reading"."service" = 'ziwei') = ("paid_reading"."ziwei_sealed" is not null) and ("paid_reading"."service" = 'tarot' or ("paid_reading"."draw_session_id" is null and "paid_reading"."kind" = 'ai')));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_ziwei_scope_check" CHECK ("paid_reading"."ziwei_scope" is null or "paid_reading"."ziwei_scope" in ('decade', 'year', 'question'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_ziwei_sealed_check" CHECK ("paid_reading"."ziwei_sealed" is null or octet_length("paid_reading"."ziwei_sealed") between 29 and 32768);--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_spread_check" CHECK ("paid_reading"."spread" is null or "paid_reading"."spread" in ('one', 'three'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_product_check" CHECK ("price"."product" in ('ai_reading', 'reader_reading', 'challenge', 'daily_pass', 'ziwei_ai'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_spread_check" CHECK ("price"."spread" in ('one', 'three', 'd14', 'd30', 'decade', 'year', 'question'));
-- Orders shows which service and scope a reading is; never its sealed chart.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (service, ziwei_scope) ON paid_reading TO astro_admin;
  END IF;
END
$$;
