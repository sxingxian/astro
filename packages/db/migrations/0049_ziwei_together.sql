ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_ziwei_scope_check";--> statement-breakpoint
ALTER TABLE "price" DROP CONSTRAINT "price_spread_check";--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_ziwei_scope_check" CHECK ("paid_reading"."ziwei_scope" is null or "paid_reading"."ziwei_scope" in ('decade', 'year', 'question', 'chart', 'pair'));--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_spread_check" CHECK ("price"."spread" in ('one', 'three', 'd14', 'd30', 'decade', 'year', 'question', 'chart', 'pair'));