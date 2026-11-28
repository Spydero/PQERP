-- Existing movements have timestamps and dependency links, but no recorded sequence.
ALTER TABLE "Movement" ADD COLUMN "postingOrder" numeric(20,0);
CREATE SEQUENCE valuation_movement_order OWNED BY "Movement"."postingOrder";
-- Append-only stock roles can post through the default without owning a sequence.
CREATE FUNCTION valuation_posting_order() RETURNS bigint LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog AS $$ SELECT nextval('public.valuation_movement_order'::regclass) $$;
ALTER TABLE "Movement" ALTER COLUMN "postingOrder" SET DEFAULT valuation_posting_order();
