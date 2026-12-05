-- Why a paid reading's AI tries failed, for Orders and refunds, and when a service last failed in one, for AI settings.
ALTER TABLE "ai_service" ADD COLUMN "last_error_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD COLUMN "failures" jsonb;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT UPDATE (last_error_at) ON ai_service TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (failures) ON paid_reading TO astro_admin;
  END IF;
END
$$;
