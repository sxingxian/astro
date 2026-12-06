-- A general reading (7 Dec): an AI reading of an own-deck or seasonal draw may be bought without a question, stored
-- as an empty string. The Ask tab still requires one (checked by the API).
ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_question_check";--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_question_check" CHECK (char_length("paid_reading"."question") <= 280);