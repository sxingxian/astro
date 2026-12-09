CREATE TABLE "ziwei_profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sealed" "bytea",
	"key_version" smallint DEFAULT 1 NOT NULL,
	"engine" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"change_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ziwei_profile_sealed_check" CHECK ("ziwei_profile"."sealed" is null or octet_length("ziwei_profile"."sealed") between 29 and 16384),
	CONSTRAINT "ziwei_profile_engine_check" CHECK (("ziwei_profile"."sealed" is null) = ("ziwei_profile"."engine" is null) and ("ziwei_profile"."engine" is null or char_length("ziwei_profile"."engine") <= 80)),
	CONSTRAINT "ziwei_profile_key_version_check" CHECK ("ziwei_profile"."key_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ziwei_profile" ADD CONSTRAINT "ziwei_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- The app reads and writes its own row (the default privileges from 0001 already cover it). The portal never sees
-- birth details: say so explicitly, so a later broad grant can't open it by accident.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON ziwei_profile FROM astro_admin;
  END IF;
END
$$;
