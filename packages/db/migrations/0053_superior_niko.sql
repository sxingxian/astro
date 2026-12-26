CREATE TABLE "niko_link" (
	"user_id" text PRIMARY KEY NOT NULL,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"token_hash" text,
	"linked_at" timestamp with time zone,
	"hour" timestamp with time zone,
	"asked" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "niko_link_code_hash_unique" UNIQUE("code_hash"),
	CONSTRAINT "niko_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "niko_link" ADD CONSTRAINT "niko_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;