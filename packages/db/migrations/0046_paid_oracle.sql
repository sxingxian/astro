ALTER TABLE "paid_reading" DROP CONSTRAINT "paid_reading_service_check";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "paid_read_mode" text DEFAULT 'tarot' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_service_check" CHECK ("paid_reading"."service" in ('tarot', 'ziwei', 'oracle') and ("paid_reading"."service" <> 'ziwei') = ("paid_reading"."spread" is not null) and ("paid_reading"."service" = 'ziwei') = ("paid_reading"."ziwei_scope" is not null) and ("paid_reading"."service" = 'ziwei') = ("paid_reading"."ziwei_sealed" is not null) and ("paid_reading"."service" <> 'ziwei' or ("paid_reading"."draw_session_id" is null and "paid_reading"."picked_by" = 'person')) and ("paid_reading"."service" <> 'oracle' or "paid_reading"."picked_by" = 'person'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_paid_read_mode_check" CHECK ("user"."paid_read_mode" in ('tarot', 'oracle'));--> statement-breakpoint
-- An oracle reading never carries a guidance card: a paid one neither (the oracle cards are the reading).
CREATE OR REPLACE FUNCTION guidance_card_not_on_oracle() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.session_id IS NOT NULL AND EXISTS (SELECT 1 FROM draw_session s WHERE s.id = NEW.session_id AND s.spread LIKE 'oracle%') THEN
    RAISE EXCEPTION 'an oracle reading has no guidance card' USING ERRCODE = '23514';
  END IF;
  IF NEW.paid_reading_id IS NOT NULL AND EXISTS (SELECT 1 FROM paid_reading r WHERE r.id = NEW.paid_reading_id AND r.service = 'oracle') THEN
    RAISE EXCEPTION 'an oracle reading has no guidance card' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS guidance_card_not_on_oracle ON guidance_card;--> statement-breakpoint
CREATE TRIGGER guidance_card_not_on_oracle BEFORE INSERT OR UPDATE OF session_id, paid_reading_id ON guidance_card
  FOR EACH ROW EXECUTE FUNCTION guidance_card_not_on_oracle();
