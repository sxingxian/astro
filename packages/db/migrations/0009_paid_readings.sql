CREATE TABLE "paid_reading" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text DEFAULT 'ai' NOT NULL,
	"spread" text NOT NULL,
	"question" text NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"status" text DEFAULT 'awaiting_payment' NOT NULL,
	"step" text,
	"tries" smallint DEFAULT 0 NOT NULL,
	"revised" boolean DEFAULT false NOT NULL,
	"stripe_session_id" text,
	"payment_intent" text,
	"draw_session_id" uuid,
	"services" jsonb,
	"draft" jsonb,
	"checks" jsonb,
	"refund_reason" text,
	"refund_id" text,
	"problem" jsonb,
	"time_zone" text NOT NULL,
	"local_day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"picked_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"progress_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirm_checked_at" timestamp with time zone,
	CONSTRAINT "paid_reading_stripe_session_id_unique" UNIQUE("stripe_session_id"),
	CONSTRAINT "paid_reading_kind_check" CHECK ("paid_reading"."kind" in ('ai', 'reader')),
	CONSTRAINT "paid_reading_spread_check" CHECK ("paid_reading"."spread" in ('one', 'three')),
	CONSTRAINT "paid_reading_currency_check" CHECK ("paid_reading"."currency" in ('sgd', 'usd')),
	CONSTRAINT "paid_reading_status_check" CHECK ("paid_reading"."status" in ('awaiting_payment', 'expired', 'picking', 'writing', 'ready', 'refunding', 'refunded')),
	CONSTRAINT "paid_reading_step_check" CHECK ("paid_reading"."step" is null or "paid_reading"."step" in ('write', 'check_1', 'check_2', 'revise')),
	CONSTRAINT "paid_reading_refund_reason_check" CHECK ("paid_reading"."refund_reason" is null or "paid_reading"."refund_reason" in ('checks_failed', 'no_service', 'unsafe_question', 'stuck', 'amount_mismatch', 'manual')),
	CONSTRAINT "paid_reading_question_check" CHECK (char_length("paid_reading"."question") between 1 and 280),
	CONSTRAINT "paid_reading_amount_check" CHECK ("paid_reading"."amount_minor" >= 1)
);
--> statement-breakpoint
CREATE TABLE "price" (
	"product" text NOT NULL,
	"spread" text NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"pending_minor" integer,
	"stripe_price_id" text,
	"stripe_product_id" text,
	"sync_error" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_product_spread_currency_pk" PRIMARY KEY("product","spread","currency"),
	CONSTRAINT "price_product_check" CHECK ("price"."product" in ('ai_reading', 'reader_reading')),
	CONSTRAINT "price_spread_check" CHECK ("price"."spread" in ('one', 'three')),
	CONSTRAINT "price_currency_check" CHECK ("price"."currency" in ('sgd', 'usd')),
	CONSTRAINT "price_amount_check" CHECK ("price"."amount_minor" >= 1)
);
--> statement-breakpoint
CREATE TABLE "stripe_event" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "draw_session_user_day_uq";--> statement-breakpoint
ALTER TABLE "draw_session" ADD COLUMN "kind" text DEFAULT 'daily' NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paid_reading" ADD CONSTRAINT "paid_reading_draw_session_id_draw_session_id_fk" FOREIGN KEY ("draw_session_id") REFERENCES "public"."draw_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paid_reading_user_created_idx" ON "paid_reading" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "paid_reading_status_progress_idx" ON "paid_reading" USING btree ("status","progress_at");--> statement-breakpoint
CREATE UNIQUE INDEX "draw_session_user_day_uq" ON "draw_session" USING btree ("user_id","spread","local_day") WHERE "draw_session"."user_id" is not null and "draw_session"."kind" = 'daily';--> statement-breakpoint
ALTER TABLE "draw_session" ADD CONSTRAINT "draw_session_kind_check" CHECK ("draw_session"."kind" in ('daily', 'paid'));--> statement-breakpoint
-- start_draw (0008) again, now counting only daily draws: a paid question's draw (kind = 'paid') is never today's reading.
CREATE OR REPLACE FUNCTION start_draw(
  p_user text, p_guest text, p_ip_hash text, p_spread text, p_day date, p_tz text, p_now timestamptz,
  p_utc_day date, p_cutoff timestamptz, p_guest_cap integer, p_decks jsonb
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
    RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id));
  END IF;

  IF p_guest IS NOT NULL THEN
    DELETE FROM draw_session WHERE id IN (SELECT id FROM draw_session WHERE guest_hash IS NOT NULL AND created_at < p_cutoff LIMIT 200);
    INSERT INTO guest_day_cap (ip_hash, local_day, count) VALUES (p_ip_hash, p_utc_day, 1)
      ON CONFLICT (ip_hash, local_day) DO UPDATE SET count = guest_day_cap.count + 1
      RETURNING count INTO n;
    IF n > p_guest_cap THEN RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'AS429'; END IF;
  END IF;

  INSERT INTO draw_session (user_id, guest_hash, spread, local_day, time_zone, status, created_at)
    VALUES (p_user, p_guest, p_spread, p_day, p_tz, 'picking', p_now)
    ON CONFLICT DO NOTHING
    RETURNING * INTO s;
  IF s.id IS NOT NULL THEN
    INSERT INTO draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
      SELECT s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
      FROM jsonb_to_recordset(p_decks) AS x(stage text, "order" text[], orientations text[], salt text, fingerprint text);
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
  RETURN jsonb_build_object('session', to_jsonb(s), 'decks', (SELECT coalesce(jsonb_agg(to_jsonb(k)), '[]'::jsonb) FROM draw_deck k WHERE k.session_id = s.id));
END
$$;
--> statement-breakpoint
-- Paid readings live in the app. The portal sees orders without their question or reading text, and can only mark
-- one for a refund (astro-api makes the refund). Prices are changed only in the portal; the app reads them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_web') THEN
    REVOKE ALL ON paid_reading, price, stripe_event FROM astro_web;
    GRANT SELECT, INSERT, UPDATE ON paid_reading TO astro_web;
    GRANT SELECT ON price TO astro_web;
    GRANT SELECT, INSERT, DELETE ON stripe_event TO astro_web;
    GRANT SELECT ON ai_service, ai_role_slot TO astro_web;
    GRANT UPDATE (cooldown_until, last_error) ON ai_service TO astro_web;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'astro_admin') THEN
    REVOKE ALL ON paid_reading, price, stripe_event FROM astro_admin;
    GRANT SELECT, INSERT, UPDATE ON price TO astro_admin;
    GRANT SELECT (id, user_id, kind, spread, currency, amount_minor, status, refund_reason, problem, services, created_at, paid_at, picked_at, ready_at, refunded_at) ON paid_reading TO astro_admin;
    GRANT UPDATE (status, refund_reason, progress_at) ON paid_reading TO astro_admin;
  END IF;
END
$$;
