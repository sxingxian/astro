CREATE TABLE "ziwei_person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"relation" text NOT NULL,
	"label" "bytea" NOT NULL,
	"sealed" "bytea" NOT NULL,
	"engine" text NOT NULL,
	"key_version" smallint DEFAULT 1 NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ziwei_person_relation_check" CHECK ("ziwei_person"."relation" in ('partner', 'parent', 'child', 'sibling', 'friend', 'other')),
	CONSTRAINT "ziwei_person_label_check" CHECK (octet_length("ziwei_person"."label") between 29 and 512),
	CONSTRAINT "ziwei_person_sealed_check" CHECK (octet_length("ziwei_person"."sealed") between 29 and 16384),
	CONSTRAINT "ziwei_person_engine_check" CHECK (char_length("ziwei_person"."engine") <= 80),
	CONSTRAINT "ziwei_person_key_version_check" CHECK ("ziwei_person"."key_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ziwei_person_add" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ziwei_person" ADD CONSTRAINT "ziwei_person_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ziwei_person_add" ADD CONSTRAINT "ziwei_person_add_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ziwei_person_user_idx" ON "ziwei_person" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ziwei_person_add_user_at_idx" ON "ziwei_person_add" USING btree ("user_id","at");--> statement-breakpoint
-- Kept charts' limits (Part 6): at most 5 per account, at most 10 adds in 30 days. Checked under a per-account lock,
-- so two adds at once can't both slip under; each add is logged so deleting and re-adding still counts.
CREATE OR REPLACE FUNCTION ziwei_person_limits() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ziwei_person:' || NEW.user_id));
  -- Older adds no longer count: drop them rather than keep a growing log.
  DELETE FROM ziwei_person_add WHERE user_id = NEW.user_id AND at <= now() - interval '30 days';
  IF (SELECT count(*) FROM ziwei_person WHERE user_id = NEW.user_id) >= 5 THEN
    RAISE EXCEPTION 'ziwei_people_full' USING ERRCODE = 'ZP001';
  END IF;
  IF (SELECT count(*) FROM ziwei_person_add WHERE user_id = NEW.user_id AND at > now() - interval '30 days') >= 10 THEN
    RAISE EXCEPTION 'ziwei_people_adds' USING ERRCODE = 'ZP002';
  END IF;
  INSERT INTO ziwei_person_add (user_id) VALUES (NEW.user_id);
  RETURN NEW;
END
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS ziwei_person_limits ON ziwei_person;--> statement-breakpoint
CREATE TRIGGER ziwei_person_limits BEFORE INSERT ON ziwei_person FOR EACH ROW EXECUTE FUNCTION ziwei_person_limits();--> statement-breakpoint
-- The app reads and writes its own rows (default privileges from 0001). The portal never sees them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON ziwei_person FROM astro_admin;
    REVOKE ALL ON ziwei_person_add FROM astro_admin;
  END IF;
END
$$;
