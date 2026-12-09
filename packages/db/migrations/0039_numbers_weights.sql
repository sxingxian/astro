CREATE TABLE "numbers_weights" (
	"version" integer PRIMARY KEY NOT NULL,
	"personal" jsonb NOT NULL,
	"date" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"published_at" timestamp with time zone,
	"published_by" text,
	CONSTRAINT "numbers_weights_version_check" CHECK ("numbers_weights"."version" >= 1),
	CONSTRAINT "numbers_weights_size_check" CHECK (octet_length("numbers_weights"."personal"::text) <= 2000 and octet_length("numbers_weights"."date"::text) <= 2000)
);
--> statement-breakpoint
ALTER TABLE "numbers_weights" ADD CONSTRAINT "numbers_weights_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "numbers_weights" ADD CONSTRAINT "numbers_weights_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "numbers_weights_one_draft_uq" ON "numbers_weights" USING btree ((true)) WHERE "numbers_weights"."published_at" is null;--> statement-breakpoint
CREATE INDEX "numbers_weights_published_idx" ON "numbers_weights" USING btree ("published_at");--> statement-breakpoint
-- The portal edits and publishes versions; it reads the passes list in Orders (no Stripe session or refund ids).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON numbers_weights TO astro_admin;
    GRANT SELECT (id, user_id, days, status, currency, amount_minor, stripe_mode, payment_intent, starts_on, ends_on, created_at, paid_at, refunded_at) ON daily_pass TO astro_admin;
  END IF;
END
$$;
--> statement-breakpoint
-- A published version is a record of what people saw: its points and dates can't be edited, nor the row deleted, by
-- anyone. Only who made it may be cleared (set to null when that staff account is deleted).
CREATE FUNCTION numbers_weights_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.published_at IS NOT NULL AND (TG_OP = 'DELETE' OR (NEW.version, NEW.personal, NEW.date, NEW.created_at, NEW.published_at) IS DISTINCT FROM (OLD.version, OLD.personal, OLD.date, OLD.created_at, OLD.published_at)) THEN
    RAISE EXCEPTION 'published numbers_weights versions are fixed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;
--> statement-breakpoint
CREATE TRIGGER numbers_weights_frozen BEFORE UPDATE OR DELETE ON numbers_weights FOR EACH ROW EXECUTE FUNCTION numbers_weights_frozen();
