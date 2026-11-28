CREATE TABLE "ValuationAdjustment" (
  "portionId" text PRIMARY KEY REFERENCES "FinancePortion"(id),
  "orgId" text NOT NULL,
  "receiptId" text NOT NULL,
  "documentId" text NOT NULL,
  "effective" date NOT NULL,
  "postedAt" timestamp(3) NOT NULL,
  "difference" numeric(38,4),
  FOREIGN KEY ("orgId","receiptId") REFERENCES "Receipt"("orgId",id),
  FOREIGN KEY ("orgId","documentId") REFERENCES "FinanceDocument"("orgId",id)
);
CREATE INDEX "ValuationAdjustment_org_posted" ON "ValuationAdjustment" ("orgId","postedAt");

-- Shared projection for historical migration and future posts. A goods-return credit
-- settles the physical dispatch; the method-specific settlement variance is computed on replay.
CREATE VIEW valuation_supplier_portions AS
SELECT p.id AS "portionId", p."orgId", r.id AS "receiptId", d.id AS "documentId", d.effective, d."postedAt",
 CASE WHEN d.kind='Bill' THEN (p.evidence->>'knownCost')::numeric - r.cost*p.quantity
      WHEN p.evidence->>'costCredit' IS NULL THEN NULL
      WHEN p.evidence->>'category'='Goods return' THEN 0
      ELSE -(p.evidence->>'costCredit')::numeric END AS difference
FROM "FinanceDocument" d JOIN "FinancePortion" p ON (p."orgId",p."documentId")=(d."orgId",d.id)
LEFT JOIN "FinanceDocument" bill ON (bill."orgId",bill.id)=(d."orgId",d."sourceId") AND bill.kind='Bill'
LEFT JOIN "FinancePortion" original ON original.id=p."sourceId" AND original."documentId"=bill.id
JOIN "Receipt" r ON r."orgId"=d."orgId" AND r.id=CASE WHEN d.kind='Bill' THEN p."sourceId" ELSE original."sourceId" END
WHERE d.kind IN ('Bill','Credit') AND d."postedAt" IS NOT NULL;

INSERT INTO "ValuationAdjustment" SELECT * FROM valuation_supplier_portions;
CREATE FUNCTION append_valuation_adjustments() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public."ValuationAdjustment" SELECT * FROM public.valuation_supplier_portions WHERE "documentId"=NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER valuation_supplier_post AFTER UPDATE OF "postedAt" ON "FinanceDocument"
FOR EACH ROW WHEN (OLD."postedAt" IS NULL AND NEW."postedAt" IS NOT NULL AND NEW.kind IN ('Bill','Credit'))
EXECUTE FUNCTION append_valuation_adjustments();
CREATE TRIGGER valuation_adjustment_immutable BEFORE UPDATE OR DELETE ON "ValuationAdjustment"
FOR EACH ROW EXECUTE FUNCTION protect_valuation_close();
