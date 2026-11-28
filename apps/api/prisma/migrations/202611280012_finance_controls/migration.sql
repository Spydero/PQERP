ALTER TABLE "FinanceDocument"
  ADD FOREIGN KEY ("orgId","orderId") REFERENCES "SalesOrder" ("orgId",id),
  ADD FOREIGN KEY ("orgId","orderId","shipmentId") REFERENCES "Shipment" ("orgId","orderId",id),
  ADD FOREIGN KEY ("orgId","sourceId") REFERENCES "FinanceDocument" ("orgId",id),
  ADD FOREIGN KEY ("orgId","returnId") REFERENCES "GoodsReturn" ("orgId",id),
  ADD CHECK (amount >= 0);
ALTER TABLE "FinancePortion" ADD CHECK (quantity >= 0 AND amount >= 0);
ALTER TABLE "CashEntry" ADD CHECK (account IN ('Cash','Bank'));
CREATE UNIQUE INDEX finance_dispatch_reference ON "FinanceDocument" ("orgId","orderId",reference) WHERE kind='Invoice' AND "postedAt" IS NOT NULL;
CREATE UNIQUE INDEX finance_cash_reference ON "FinanceDocument" ("orgId",kind,reference) WHERE kind IN ('Customer receipt','Supplier payment','Expense','Transfer','Refund') AND "postedAt" IS NOT NULL;

-- Fulfilment resolution and IRP registration have their own audit trails after posting.
CREATE FUNCTION preserve_issued_finance_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."postedAt" IS NOT NULL THEN
    IF TG_OP='DELETE' OR
       (to_jsonb(OLD) - ARRAY['shipmentId','resolvedAt','registrationState','registrationResponse','irn'])
         IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['shipmentId','resolvedAt','registrationState','registrationResponse','irn'])
       OR (OLD."shipmentId" IS NOT NULL AND NEW."shipmentId" IS DISTINCT FROM OLD."shipmentId")
       OR (OLD."resolvedAt" IS NOT NULL AND NEW."resolvedAt" IS DISTINCT FROM OLD."resolvedAt")
       OR (OLD.irn IS NOT NULL AND (OLD.irn, OLD."registrationResponse", OLD."registrationState") IS DISTINCT FROM
           (NEW.irn, NEW."registrationResponse", NEW."registrationState")) THEN
      RAISE EXCEPTION 'Posted financial documents must be corrected with a linked document';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_posted_finance BEFORE UPDATE OR DELETE ON "FinanceDocument"
FOR EACH ROW EXECUTE FUNCTION preserve_issued_finance_document();
