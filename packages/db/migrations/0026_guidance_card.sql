CREATE TABLE "guidance_card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid,
	"paid_reading_id" uuid,
	"role" text,
	"source" text NOT NULL,
	"order" text[],
	"salt" text,
	"fingerprint" char(32),
	"pick" smallint,
	"deck_name" text,
	"card_name" text,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"picked_at" timestamp with time zone,
	CONSTRAINT "guidance_card_session_id_unique" UNIQUE("session_id"),
	CONSTRAINT "guidance_card_paid_reading_id_unique" UNIQUE("paid_reading_id"),
	CONSTRAINT "guidance_card_link_check" CHECK (("guidance_card"."session_id" is null) <> ("guidance_card"."paid_reading_id" is null)),
	CONSTRAINT "guidance_card_role_check" CHECK ("guidance_card"."role" is null or "guidance_card"."role" in ('theme', 'advice')),
	CONSTRAINT "guidance_card_role_set_check" CHECK ("guidance_card"."role" is not null or "guidance_card"."paid_reading_id" is not null),
	CONSTRAINT "guidance_card_source_check" CHECK ("guidance_card"."source" in ('sealed', 'own_deck')),
	CONSTRAINT "guidance_card_sealed_check" CHECK ("guidance_card"."source" <> 'sealed' or (cardinality("guidance_card"."order") = 52 and "guidance_card"."salt" is not null and "guidance_card"."fingerprint" is not null and "guidance_card"."deck_name" is null and "guidance_card"."card_name" is null and "guidance_card"."message" is null and ("guidance_card"."pick" is null or "guidance_card"."pick" between 0 and 51))),
	CONSTRAINT "guidance_card_typed_check" CHECK ("guidance_card"."source" <> 'own_deck' or ("guidance_card"."order" is null and "guidance_card"."salt" is null and "guidance_card"."fingerprint" is null and "guidance_card"."pick" is null and "guidance_card"."paid_reading_id" is null and char_length("guidance_card"."card_name") between 1 and 60 and ("guidance_card"."deck_name" is null or char_length("guidance_card"."deck_name") between 1 and 60) and ("guidance_card"."message" is null or char_length("guidance_card"."message") between 1 and 280))),
	CONSTRAINT "guidance_card_picked_check" CHECK (("guidance_card"."pick" is null) = ("guidance_card"."picked_at" is null))
);
--> statement-breakpoint
ALTER TABLE "reader_log_entry" ADD COLUMN "guidance" jsonb;--> statement-breakpoint
ALTER TABLE "reader_profile" ADD COLUMN "reads_oracle" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "guidance_role" text DEFAULT 'advice' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "paid_guidance" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "oracle_deck_name" text;--> statement-breakpoint
ALTER TABLE "guidance_card" ADD CONSTRAINT "guidance_card_session_id_draw_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."draw_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guidance_card" ADD CONSTRAINT "guidance_card_paid_reading_id_paid_reading_id_fk" FOREIGN KEY ("paid_reading_id") REFERENCES "public"."paid_reading"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_log_entry" ADD CONSTRAINT "reader_log_entry_guidance_check" CHECK ("reader_log_entry"."guidance" is null or (jsonb_typeof("reader_log_entry"."guidance") = 'object' and octet_length("reader_log_entry"."guidance"::text) <= 2000));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_guidance_role_check" CHECK ("user"."guidance_role" in ('theme', 'advice', 'none'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_paid_guidance_check" CHECK ("user"."paid_guidance" in ('theme', 'advice', 'none'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_oracle_deck_name_check" CHECK ("user"."oracle_deck_name" is null or char_length("user"."oracle_deck_name") between 1 and 60);
--> statement-breakpoint
-- start_draw (0023) with a trailing p_guidance: { role, order, salt, fingerprint } seals a guidance card with a new
-- member's draw. The 12-argument function stays, so the Worker still running during a deploy can start draws.
CREATE OR REPLACE FUNCTION start_draw(
  p_user text, p_guest text, p_ip_hash text, p_spread text, p_day date, p_tz text, p_now timestamptz,
  p_utc_day date, p_cutoff timestamptz, p_guest_cap integer, p_decks jsonb, p_deck text, p_guidance jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  s draw_session;
  n integer;
BEGIN
  IF (p_user IS NULL) = (p_guest IS NULL) THEN RAISE EXCEPTION 'one of user or guest' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(CASE WHEN p_user IS NOT NULL THEN 'draw:u:' || p_user || ':' || p_spread ELSE 'draw:g:' || p_guest END));

  -- Today's reading: the person's latest (for this spread, for members) if it's still its own local day.
  SELECT * INTO s FROM draw_session d
   WHERE CASE WHEN p_user IS NOT NULL THEN d.user_id = p_user AND d.spread = p_spread ELSE d.guest_hash = p_guest END
     AND d.kind = 'daily'
   ORDER BY d.created_at DESC LIMIT 1;
  IF FOUND AND (p_now AT TIME ZONE s.time_zone)::date = s.local_day THEN
    RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id), 'guidance', (SELECT to_jsonb(g) FROM guidance_card g WHERE g.session_id = s.id));
  END IF;

  IF p_guest IS NOT NULL THEN
    DELETE FROM draw_session WHERE id IN (SELECT id FROM draw_session WHERE guest_hash IS NOT NULL AND created_at < p_cutoff LIMIT 200);
    INSERT INTO guest_day_cap (ip_hash, local_day, count) VALUES (p_ip_hash, p_utc_day, 1)
      ON CONFLICT (ip_hash, local_day) DO UPDATE SET count = guest_day_cap.count + 1
      RETURNING count INTO n;
    IF n > p_guest_cap THEN RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'AS429'; END IF;
  END IF;

  INSERT INTO draw_session (user_id, guest_hash, spread, local_day, time_zone, status, created_at, deck)
    VALUES (p_user, p_guest, p_spread, p_day, p_tz, 'picking', p_now, p_deck)
    ON CONFLICT DO NOTHING
    RETURNING * INTO s;
  IF s.id IS NOT NULL THEN
    INSERT INTO draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
      SELECT s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
      FROM jsonb_to_recordset(p_decks) AS x(stage text, "order" text[], orientations text[], salt text, fingerprint text);
    -- The guidance card, sealed with the draw (guidance card, 9 Dec): only for members, only when asked for.
    IF p_guidance IS NOT NULL AND p_user IS NOT NULL THEN
      INSERT INTO guidance_card (session_id, role, source, "order", salt, fingerprint)
        SELECT s.id, x.role, 'sealed', x."order", x.salt, x.fingerprint
        FROM jsonb_to_record(p_guidance) AS x(role text, "order" text[], salt text, fingerprint text);
    END IF;
  ELSE
    -- A reading already holds this calendar day in the person's current timezone (for example after a move west):
    -- that one is today's.
    SELECT * INTO s FROM draw_session d
     WHERE (CASE WHEN p_user IS NOT NULL THEN d.user_id = p_user AND d.spread = p_spread ELSE d.guest_hash = p_guest END)
       AND d.local_day = p_day
       AND d.kind = 'daily'
     LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'AS404'; END IF;
  END IF;
  RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id), 'guidance', (SELECT to_jsonb(g) FROM guidance_card g WHERE g.session_id = s.id));
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION start_draw(text, text, text, text, date, text, timestamptz, date, timestamptz, integer, jsonb, text, jsonb) FROM PUBLIC;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    GRANT EXECUTE ON FUNCTION start_draw(text, text, text, text, date, text, timestamptz, date, timestamptz, integer, jsonb, text, jsonb) TO astro_web;
  END IF;
  -- The portal counts readings with a guidance card and sees whether a paid reading has one; never typed text.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    GRANT SELECT (id, session_id, paid_reading_id, role, source, created_at, picked_at) ON guidance_card TO astro_admin;
  END IF;
END
$$;
