-- Telegram readings through a partner bot (Metadosi, 9 Dec). Expand only: the Worker still running during a deploy never
-- sets partner_subject, so every row it writes still passes the new checks.
--
-- A partner person is `<partner>:<uuid>`: a random id the partner keeps per person and bot (never a Telegram id). They
-- get one free reading per spread per local day, like a member, and their readings are kept for 30 days.
ALTER TABLE "draw_session" DROP CONSTRAINT "draw_session_actor_check";--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "partner_subject" text;--> statement-breakpoint
CREATE UNIQUE INDEX "draw_session_partner_day_uq" ON "draw_session" USING btree ("partner_subject","spread","local_day") WHERE "draw_session"."partner_subject" is not null;--> statement-breakpoint
CREATE INDEX "draw_session_partner_created_idx" ON "draw_session" USING btree ("created_at") WHERE "draw_session"."partner_subject" is not null;--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_partner_check" CHECK ("draw_session"."partner_subject" is null or ("draw_session"."partner_subject" ~ '^[a-z]{2,16}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and "draw_session"."kind" = 'daily'));--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_actor_check" CHECK (num_nonnulls("draw_session"."user_id", "draw_session"."guest_hash", "draw_session"."partner_subject") = 1);--> statement-breakpoint
-- start_partner_draw: start_draw's member path for a partner person, as one call over Neon's HTTPS driver. Returns
-- {"session", "decks"}; today's reading for this spread if there is one. Also deletes up to 200 partner readings
-- older than p_cutoff (30 days), so they never pile up without a cron.
CREATE OR REPLACE FUNCTION start_partner_draw(
  p_subject text, p_spread text, p_day date, p_tz text, p_now timestamptz, p_cutoff timestamptz, p_decks jsonb, p_deck text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  s draw_session;
BEGIN
  IF p_subject IS NULL OR p_spread NOT IN ('one', 'three') THEN RAISE EXCEPTION 'bad partner draw' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('draw:p:' || p_subject || ':' || p_spread));

  SELECT * INTO s FROM draw_session d
   WHERE d.partner_subject = p_subject AND d.spread = p_spread AND d.kind = 'daily'
   ORDER BY d.created_at DESC LIMIT 1;
  IF FOUND AND (p_now AT TIME ZONE s.time_zone)::date = s.local_day THEN
    RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id));
  END IF;

  DELETE FROM draw_session WHERE id IN (SELECT id FROM draw_session WHERE partner_subject IS NOT NULL AND created_at < p_cutoff LIMIT 200);

  INSERT INTO draw_session (partner_subject, spread, local_day, time_zone, status, created_at, deck)
    VALUES (p_subject, p_spread, p_day, p_tz, 'picking', p_now, p_deck)
    ON CONFLICT DO NOTHING
    RETURNING * INTO s;
  IF s.id IS NOT NULL THEN
    INSERT INTO draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
      SELECT s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
      FROM jsonb_to_recordset(p_decks) AS x(stage text, "order" text[], orientations text[], salt text, fingerprint text);
  ELSE
    SELECT * INTO s FROM draw_session d
     WHERE d.partner_subject = p_subject AND d.spread = p_spread AND d.local_day = p_day AND d.kind = 'daily'
     LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'AS404'; END IF;
  END IF;
  RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id));
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION start_partner_draw(text, text, date, text, timestamptz, timestamptz, jsonb, text) FROM PUBLIC;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT EXECUTE ON FUNCTION start_partner_draw(text, text, date, text, timestamptz, timestamptz, jsonb, text) TO astro_web;
  END IF;
END
$$;
