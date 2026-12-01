-- Plan 5 Part 4b: seasonal spreads. A seasonal draw is a draw_session of kind and spread 'season', keyed by its season
-- (lny-2027, mid-autumn-2027, new-year-2028, birthday-2027): one per account per key, kept when deleted, so a season can
-- never be drawn twice. Only accounts draw them. user.birthday is the month and day of the Birthday spread.
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_spread_check";--> statement-breakpoint
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_kind_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "season" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "birthday" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "birthday_set_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "draw_session_season_uq" ON "draw_session" USING btree ("user_id","season") WHERE "draw_session"."kind" = 'season';--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_season_check" CHECK (("draw_session"."kind" = 'season') = ("draw_session"."season" is not null) and ("draw_session"."kind" <> 'season' or "draw_session"."user_id" is not null) and ("draw_session"."kind" = 'season') = ("draw_session"."spread" = 'season') and ("draw_session"."season" is null or "draw_session"."season" ~ '^(lny|mid-autumn|new-year|birthday)-[0-9]{4}$'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_spread_check" CHECK ("draw_session"."spread" in ('one', 'three', 'season'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_kind_check" CHECK ("draw_session"."kind" in ('daily', 'paid', 'own', 'season'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_birthday_check" CHECK ("user"."birthday" is null or "user"."birthday" ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');