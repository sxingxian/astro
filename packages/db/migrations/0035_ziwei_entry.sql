CREATE TABLE "ziwei_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"period" text NOT NULL,
	"local_day" date NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ziwei_entry_kind_check" CHECK ("ziwei_entry"."kind" in ('month', 'day')),
	CONSTRAINT "ziwei_entry_period_check" CHECK (("ziwei_entry"."kind" = 'month' and "ziwei_entry"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])L?$') or ("ziwei_entry"."kind" = 'day' and "ziwei_entry"."period" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')),
	CONSTRAINT "ziwei_entry_data_check" CHECK (octet_length("ziwei_entry"."data"::text) <= 1000)
);
--> statement-breakpoint
ALTER TABLE "ziwei_entry" ADD CONSTRAINT "ziwei_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ziwei_entry_period_uq" ON "ziwei_entry" USING btree ("user_id","kind","period");--> statement-breakpoint
CREATE INDEX "ziwei_entry_user_created_idx" ON "ziwei_entry" USING btree ("user_id","created_at");