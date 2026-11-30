-- Every Worker has called accept_invite(bytea, text, bigint) since migration 0006; the 2-argument wrapper kept for
-- the switch is no longer used.
DROP FUNCTION IF EXISTS accept_invite(bytea, text);
