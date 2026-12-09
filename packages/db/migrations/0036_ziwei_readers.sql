ALTER TABLE "reader_profile" ADD COLUMN "reads_ziwei" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD COLUMN "ziwei_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD COLUMN "ziwei_approved_by" text;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD CONSTRAINT "reader_profile_ziwei_approved_by_user_id_fk" FOREIGN KEY ("ziwei_approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD CONSTRAINT "reader_profile_ziwei_check" CHECK ("reader_profile"."ziwei_approved_at" is null or "reader_profile"."reads_ziwei");