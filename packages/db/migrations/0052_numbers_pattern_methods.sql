ALTER TABLE "numbers_method_week" DROP CONSTRAINT "numbers_method_week_method_check";--> statement-breakpoint
-- The methods' names before 22 Dec: the "heart" was the 12-digit triangle, the "opposite" the 9-complement.
UPDATE "numbers_method_week" SET "method" = 'triangle12' WHERE "method" = 'heart';--> statement-breakpoint
UPDATE "numbers_method_week" SET "method" = 'complement' WHERE "method" = 'opposite';--> statement-breakpoint
ALTER TABLE "numbers_method_week" ADD CONSTRAINT "numbers_method_week_method_check" CHECK ("numbers_method_week"."method" in ('triangle12', 'mirror', 'complement', 'triangleHeart'));