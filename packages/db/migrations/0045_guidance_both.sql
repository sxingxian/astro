ALTER TABLE "guidance_card" DROP CONSTRAINT "guidance_card_role_check";--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT "user_guidance_role_check";--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT "user_paid_guidance_check";--> statement-breakpoint
ALTER TABLE "guidance_card" ADD COLUMN "advice_pick" smallint;--> statement-breakpoint
ALTER TABLE "guidance_card" ADD COLUMN "advice_picked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guidance_card" ADD CONSTRAINT "guidance_card_both_check" CHECK (("guidance_card"."advice_pick" is null) = ("guidance_card"."advice_picked_at" is null) and ("guidance_card"."role" = 'both' or "guidance_card"."advice_pick" is null) and ("guidance_card"."role" is distinct from 'both' or "guidance_card"."source" = 'sealed') and ("guidance_card"."advice_pick" is null or ("guidance_card"."pick" is not null and "guidance_card"."advice_pick" between 0 and 51 and "guidance_card"."advice_pick" <> "guidance_card"."pick")));--> statement-breakpoint
ALTER TABLE "guidance_card" ADD CONSTRAINT "guidance_card_role_check" CHECK ("guidance_card"."role" is null or "guidance_card"."role" in ('theme', 'advice', 'both'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_guidance_role_check" CHECK ("user"."guidance_role" in ('theme', 'advice', 'both', 'none'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_paid_guidance_check" CHECK ("user"."paid_guidance" in ('theme', 'advice', 'both', 'none'));