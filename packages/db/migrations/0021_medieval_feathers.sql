-- Medieval Feathers, Part A: which physical deck a logged draw came from, and the deck each person last logged with.
ALTER TABLE "draw_session" ADD COLUMN "deck" text DEFAULT 'astro' NOT NULL;--> statement-breakpoint
ALTER TABLE "reader_log_entry" ADD COLUMN "deck" text DEFAULT 'astro' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "log_deck" text DEFAULT 'astro' NOT NULL;--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_deck_check" CHECK ("draw_session"."deck" = 'astro' or ("draw_session"."deck" = 'medieval_feathers' and "draw_session"."source" in ('reader_deck', 'own_deck')));--> statement-breakpoint
ALTER TABLE "reader_log_entry" ADD CONSTRAINT "reader_log_entry_deck_check" CHECK ("reader_log_entry"."deck" in ('astro', 'medieval_feathers'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_log_deck_check" CHECK ("user"."log_deck" in ('astro', 'medieval_feathers'));