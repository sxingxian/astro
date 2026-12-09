CREATE TABLE "number_day" (
	"user_id" text NOT NULL,
	"local_date" date NOT NULL,
	"algo_version" text NOT NULL,
	"sealed" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "number_day_user_id_local_date_pk" PRIMARY KEY("user_id","local_date"),
	CONSTRAINT "number_day_sealed_check" CHECK (octet_length("number_day"."sealed") between 29 and 65536)
);
--> statement-breakpoint
ALTER TABLE "number_day" ADD CONSTRAINT "number_day_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The app reads and writes its own rows (default privileges from 0001). The portal never sees them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON number_day FROM astro_admin;
  END IF;
END
$$;
