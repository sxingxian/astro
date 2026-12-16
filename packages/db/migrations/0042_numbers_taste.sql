CREATE TABLE "numbers_taste" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sealed" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "numbers_taste_sealed_check" CHECK (octet_length("numbers_taste"."sealed") between 29 and 65536)
);
--> statement-breakpoint
ALTER TABLE "numbers_taste" ADD CONSTRAINT "numbers_taste_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The app reads and writes its own rows (default privileges from 0001). The portal never sees them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON numbers_taste FROM astro_admin;
  END IF;
END
$$;
