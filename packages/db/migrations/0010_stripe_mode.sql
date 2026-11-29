ALTER TABLE "paid_reading" ADD COLUMN "stripe_mode" text DEFAULT 'test' NOT NULL;--> statement-breakpoint
ALTER TABLE "price" ADD COLUMN "mode" text DEFAULT 'test' NOT NULL;--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_product_spread_currency_pk";--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_product_spread_currency_mode_pk" PRIMARY KEY("product","spread","currency","mode");--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_stripe_mode_check" CHECK ("paid_reading"."stripe_mode" in ('test', 'live'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_mode_check" CHECK ("price"."mode" in ('test', 'live'));--> statement-breakpoint
-- Everything before this update was made in Stripe's test mode (sandbox), so existing prices and readings are 'test'.
-- The portal may see which mode an order was paid in (to mark test orders); never its question or reading.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (stripe_mode) ON paid_reading TO astro_admin;
  END IF;
END
$$;
