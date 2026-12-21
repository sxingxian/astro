ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_spread_check";--> statement-breakpoint
ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_spread_check";--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_spread_check";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "read_reversed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_celtic_check" CHECK ("draw_session"."spread" <> 'celtic' or ("draw_session"."kind" = 'paid' and "draw_session"."source" = 'sealed'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_extra_check" CHECK ("draw_session"."spread" not in ('sao', 'mbs', 'paths') or ("draw_session"."user_id" is not null and "draw_session"."kind" = 'daily' and "draw_session"."source" = 'sealed'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_spread_check" CHECK ("draw_session"."spread" in ('one', 'three', 'season', 'oracle_one', 'oracle_three', 'oracle_own', 'sao', 'mbs', 'paths', 'celtic'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_celtic_check" CHECK ("paid_reading"."spread" is distinct from 'celtic' or ("paid_reading"."kind" = 'ai' and "paid_reading"."service" = 'tarot' and "paid_reading"."picked_by" = 'person'));--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_spread_check" CHECK ("paid_reading"."spread" is null or "paid_reading"."spread" in ('one', 'three', 'celtic'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_spread_check" CHECK ("price"."spread" in ('one', 'three', 'd14', 'd30', 'decade', 'year', 'question', 'chart', 'pair', 'celtic'));