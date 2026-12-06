-- The daily AI spending cap, enforced: each service's prices (per million tokens, in millionths of a dollar) and what
-- the AI calls cost each UTC day. At the cap AI readings and paid challenges stop selling until the next UTC day.
CREATE TABLE "ai_spend" (
	"day" date PRIMARY KEY NOT NULL,
	"micro_usd" bigint DEFAULT 0 NOT NULL,
	"alerted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ai_service" ADD COLUMN "price_in_micro" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_service" ADD COLUMN "price_out_micro" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DO $$
BEGIN
  -- The app adds to the day's total and marks the owner's email; the portal adds its own tests and reads the total.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT SELECT, INSERT, UPDATE ON ai_spend TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT, INSERT, UPDATE ON ai_spend TO astro_admin;
  END IF;
END
$$;
