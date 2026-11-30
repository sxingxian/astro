-- Plan 5 Part 1: draws people log from their own physical deck. They live beside daily and paid draws (kind 'own',
-- source 'own_deck'), carry an optional question, and don't count toward the once-a-day daily draw.
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_kind_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_kind_check" CHECK ("draw_session"."kind" in ('daily', 'paid', 'own'));--> statement-breakpoint
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_source_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_source_check" CHECK ("draw_session"."source" in ('sealed', 'reader_deck', 'own_deck'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "question" text;--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_question_check" CHECK ("draw_session"."question" is null or ("draw_session"."kind" = 'own' and char_length("draw_session"."question") <= 280));--> statement-breakpoint
CREATE INDEX "draw_session_own_day_idx" ON "draw_session" USING btree ("user_id","local_day") WHERE "draw_session"."kind" = 'own';
