CREATE TABLE "numbers_profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sealed" "bytea",
	"key_version" smallint DEFAULT 1 NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"change_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "numbers_profile_sealed_check" CHECK ("numbers_profile"."sealed" is null or octet_length("numbers_profile"."sealed") between 29 and 1024),
	CONSTRAINT "numbers_profile_key_version_check" CHECK ("numbers_profile"."key_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "numbers_profile" ADD CONSTRAINT "numbers_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The app reads and writes its own row (the default privileges from 0001 already cover it). The portal never sees
-- birth details: say so explicitly, so a later broad grant can't open it by accident.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON numbers_profile FROM astro_admin;
  END IF;
END
$$;
