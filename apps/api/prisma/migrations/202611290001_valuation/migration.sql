CREATE TABLE "ValuationClose" (
  "orgId" text NOT NULL REFERENCES "Organization"(id),
  "through" date NOT NULL,
  "evidenceAt" timestamp(3) NOT NULL,
  "closedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedBy" text NOT NULL REFERENCES "User"(id),
  report jsonb NOT NULL,
  PRIMARY KEY ("orgId", "through")
);
CREATE FUNCTION protect_valuation_close() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Signed valuation closes are immutable';
END $$;
CREATE TRIGGER valuation_close_immutable BEFORE UPDATE OR DELETE ON "ValuationClose"
FOR EACH ROW EXECUTE FUNCTION protect_valuation_close();
