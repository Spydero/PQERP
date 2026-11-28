-- AlterTable
ALTER TABLE "SalesOrder" ADD COLUMN     "billingRequired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priceBasis" TEXT;

-- CreateTable
CREATE TABLE "FinanceProfile" (
    "orgId" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "rounding" TEXT NOT NULL,
    "series" TEXT NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "unionTerritory" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FinanceProfile_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "TaxCode" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "treatment" TEXT NOT NULL,
    "effective" DATE NOT NULL,
    "rate" DECIMAL(8,4) NOT NULL,
    "cess" DECIMAL(8,4) NOT NULL,

    CONSTRAINT "TaxCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceDocument" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "effective" DATE NOT NULL,
    "postedAt" TIMESTAMP(3),
    "reference" TEXT NOT NULL,
    "number" TEXT,
    "currency" TEXT NOT NULL,
    "partyId" TEXT,
    "partyName" TEXT,
    "orderId" TEXT,
    "shipmentId" TEXT,
    "sourceId" TEXT,
    "returnId" TEXT,
    "amount" DECIMAL(32,2) NOT NULL DEFAULT 0,
    "input" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "FinanceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePortion" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" DECIMAL(32,2) NOT NULL,
    "evidence" JSONB NOT NULL,

    CONSTRAINT "FinancePortion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashEntry" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "amount" DECIMAL(32,2) NOT NULL,

    CONSTRAINT "CashEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TaxCode_orgId_registration_classification_code_effective_key" ON "TaxCode"("orgId", "registration", "classification", "code", "effective");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDocument_shipmentId_key" ON "FinanceDocument"("shipmentId");

-- CreateIndex
CREATE INDEX "FinanceDocument_orgId_sourceId_idx" ON "FinanceDocument"("orgId", "sourceId");

-- CreateIndex
CREATE INDEX "FinanceDocument_orgId_orderId_idx" ON "FinanceDocument"("orgId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDocument_orgId_id_key" ON "FinanceDocument"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDocument_orgId_requestId_key" ON "FinanceDocument"("orgId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDocument_orgId_number_key" ON "FinanceDocument"("orgId", "number");

-- CreateIndex
CREATE INDEX "FinancePortion_orgId_sourceId_idx" ON "FinancePortion"("orgId", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "CashEntry_documentId_account_key" ON "CashEntry"("documentId", "account");

-- AddForeignKey
ALTER TABLE "FinanceProfile" ADD CONSTRAINT "FinanceProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxCode" ADD CONSTRAINT "TaxCode_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceDocument" ADD CONSTRAINT "FinanceDocument_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancePortion" ADD CONSTRAINT "FinancePortion_orgId_documentId_fkey" FOREIGN KEY ("orgId", "documentId") REFERENCES "FinanceDocument"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashEntry" ADD CONSTRAINT "CashEntry_orgId_documentId_fkey" FOREIGN KEY ("orgId", "documentId") REFERENCES "FinanceDocument"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX finance_supplier_reference ON "FinanceDocument" ("orgId","partyId",reference) WHERE kind='Bill' AND "postedAt" IS NOT NULL;
ALTER TABLE "Sku" ADD COLUMN classification TEXT;
ALTER TABLE "FinanceProfile" ADD COLUMN cutover DATE NOT NULL, ADD COLUMN jurisdiction JSONB NOT NULL;
ALTER TABLE "FinanceDocument" ADD COLUMN "resolvedAt" TIMESTAMP(3);
