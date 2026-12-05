-- Card holds: a paid reading's card is held at checkout and charged once the reading is delivered; a reading that fails
-- first lets the hold go (no refund, no Stripe fee). And the app's sweep records its own AI service retests.
ALTER TABLE "paid_reading" ADD COLUMN "held" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT UPDATE (last_test_at, last_test_ok) ON ai_service TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (held, captured_at) ON paid_reading TO astro_admin;
  END IF;
END
$$;
