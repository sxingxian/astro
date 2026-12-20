CREATE TABLE "own_oracle_card" (
	"session_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"card_name" text NOT NULL,
	"message" text,
	CONSTRAINT "own_oracle_card_session_id_position_pk" PRIMARY KEY("session_id","position"),
	CONSTRAINT "own_oracle_card_position_check" CHECK ("own_oracle_card"."position" between 1 and 3),
	CONSTRAINT "own_oracle_card_name_check" CHECK (char_length("own_oracle_card"."card_name") between 1 and 60),
	CONSTRAINT "own_oracle_card_message_check" CHECK ("own_oracle_card"."message" is null or char_length("own_oracle_card"."message") between 1 and 280)
);
--> statement-breakpoint
ALTER TABLE "draw_deck" DROP CONSTRAINT "draw_deck_stage_check";--> statement-breakpoint
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_spread_check";--> statement-breakpoint
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_deck_check";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "read_mode" text DEFAULT 'tarot' NOT NULL;--> statement-breakpoint
ALTER TABLE "own_oracle_card" ADD CONSTRAINT "own_oracle_card_session_id_draw_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."draw_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draw_deck" ADD CONSTRAINT "draw_deck_oracle_check" CHECK ("draw_deck"."stage" <> 'oracle' or (cardinality("draw_deck"."order") = 52 and "draw_deck"."orientations" <@ array['upright']::text[]));--> statement-breakpoint
ALTER TABLE "draw_deck" ADD CONSTRAINT "draw_deck_stage_check" CHECK ("draw_deck"."stage" in ('single', 'majors', 'minors', 'oracle'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_oracle_check" CHECK (("draw_session"."spread" in ('oracle_one', 'oracle_three')) = ("draw_session"."deck" = 'astro_oracle') and ("draw_session"."spread" = 'oracle_own') = ("draw_session"."deck" = 'own_oracle') and ("draw_session"."deck" <> 'astro_oracle' or ("draw_session"."source" = 'sealed' and "draw_session"."kind" in ('daily', 'paid'))) and ("draw_session"."deck" <> 'own_oracle' or ("draw_session"."source" = 'own_deck' and "draw_session"."kind" = 'own')) and ("draw_session"."spread" not like 'oracle%' or ("draw_session"."guest_hash" is null and "draw_session"."partner_subject" is null)));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_spread_check" CHECK ("draw_session"."spread" in ('one', 'three', 'season', 'oracle_one', 'oracle_three', 'oracle_own'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_deck_check" CHECK ("draw_session"."deck" in ('astro', 'astro_oracle', 'own_oracle') or ("draw_session"."deck" = 'astro_marseille' and "draw_session"."source" = 'sealed') or ("draw_session"."deck" = 'medieval_feathers' and "draw_session"."source" in ('reader_deck', 'own_deck')));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_read_mode_check" CHECK ("user"."read_mode" in ('tarot', 'oracle', 'both'));--> statement-breakpoint
-- Three ways to read (spec 2026-12-20 §4): people who chose None for the guidance card read tarot only; everyone
-- else (Theme or Advice) reads Tarot + Oracle with that role. guidance_role itself is left as it is, so the Worker
-- still running during the deploy keeps reading it the same way.
UPDATE "user" SET read_mode = CASE WHEN guidance_role = 'none' THEN 'tarot' ELSE 'both' END;--> statement-breakpoint
-- An oracle reading never carries a guidance card (the oracle cards are the reading).
CREATE OR REPLACE FUNCTION guidance_card_not_on_oracle() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.session_id IS NOT NULL AND EXISTS (SELECT 1 FROM draw_session s WHERE s.id = NEW.session_id AND s.spread LIKE 'oracle%') THEN
    RAISE EXCEPTION 'an oracle reading has no guidance card' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER guidance_card_not_on_oracle BEFORE INSERT OR UPDATE OF session_id ON guidance_card
  FOR EACH ROW EXECUTE FUNCTION guidance_card_not_on_oracle();--> statement-breakpoint
-- The portal counts oracle logs by day; never the typed names or words.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (session_id, position) ON own_oracle_card TO astro_admin;
  END IF;
END
$$;
