CREATE TABLE "sweep_lease" (
	"id" smallint PRIMARY KEY NOT NULL,
	"next_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sweep_lease_one_row" CHECK ("sweep_lease"."id" = 1)
);
--> statement-breakpoint
-- The one row, due now, so the first nudge starts the chain.
INSERT INTO "sweep_lease" ("id", "next_at") VALUES (1, to_timestamp(0)) ON CONFLICT DO NOTHING;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT SELECT, UPDATE (next_at) ON sweep_lease TO astro_web;
  END IF;
END
$$;
