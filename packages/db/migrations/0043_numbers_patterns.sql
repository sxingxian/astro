CREATE TABLE "numbers_method_week" (
	"week_start" date NOT NULL,
	"method" text NOT NULL,
	"shown" integer DEFAULT 0 NOT NULL,
	"yes" integer DEFAULT 0 NOT NULL,
	"no" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "numbers_method_week_week_start_method_pk" PRIMARY KEY("week_start","method"),
	CONSTRAINT "numbers_method_week_method_check" CHECK ("numbers_method_week"."method" in ('heart', 'mirror', 'opposite'))
);
--> statement-breakpoint
CREATE TABLE "numbers_record" (
	"user_id" text NOT NULL,
	"local_date" date NOT NULL,
	"sealed" "bytea" NOT NULL,
	CONSTRAINT "numbers_record_user_id_local_date_pk" PRIMARY KEY("user_id","local_date"),
	CONSTRAINT "numbers_record_sealed_check" CHECK (octet_length("numbers_record"."sealed") between 29 and 4096)
);
--> statement-breakpoint
ALTER TABLE "numbers_record" ADD CONSTRAINT "numbers_record_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The portal reads the weekly counts (no people, no numbers); it never sees anyone's daily record.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT ON numbers_method_week TO astro_admin;
    REVOKE ALL ON numbers_record FROM astro_admin;
  END IF;
END
$$;
