ALTER TABLE "FinanceDocument" ADD COLUMN "registrationState" TEXT, ADD COLUMN "registrationResponse" JSONB, ADD COLUMN "registrationPayload" JSONB, ADD COLUMN irn TEXT;
CREATE UNIQUE INDEX finance_irn ON "FinanceDocument" (irn) WHERE irn IS NOT NULL;
