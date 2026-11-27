BEGIN;
-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('OPENING', 'COUNT', 'ADJUSTMENT', 'REVERSAL');

-- AlterTable
ALTER TABLE "Warehouse" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Receipt" ADD COLUMN     "cancelledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "cancelledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Transfer" ADD COLUMN     "cancelledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Movement" ADD COLUMN     "entryId" TEXT,
ADD COLUMN     "originalId" TEXT,
ADD COLUMN     "warehouseId" TEXT;

-- CreateTable
CREATE TABLE "StockEntry" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "kind" "EntryKind" NOT NULL,
    "effective" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "expected" BIGINT,
    "unit" TEXT NOT NULL,
    "unitCost" DECIMAL(18,4),
    "currency" TEXT,
    "reason" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockEntry_orgId_warehouseId_skuId_kind_effective_idx" ON "StockEntry"("orgId", "warehouseId", "skuId", "kind", "effective");

-- CreateIndex
CREATE UNIQUE INDEX "StockEntry_orgId_requestId_key" ON "StockEntry"("orgId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Movement_originalId_key" ON "Movement"("originalId");

-- CreateIndex
CREATE INDEX "Movement_entryId_idx" ON "Movement"("entryId");

-- AddForeignKey
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_orgId_skuId_fkey" FOREIGN KEY ("orgId", "skuId") REFERENCES "Sku"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_orgId_warehouseId_fkey" FOREIGN KEY ("orgId", "warehouseId") REFERENCES "Warehouse"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "StockEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_originalId_fkey" FOREIGN KEY ("originalId") REFERENCES "Movement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Movement" DROP CONSTRAINT "Movement_source_sign_check",
  ADD CONSTRAINT "Movement_source_sign_check" CHECK (
    num_nonnulls("receiptId","issueId","transferId","entryId") = 1 AND quantity <> 0
    AND ("receiptId" IS NULL OR quantity > 0) AND ("issueId" IS NULL OR quantity < 0)
    AND (("entryId" IS NULL) = ("warehouseId" IS NULL))
    AND ("originalId" IS NULL OR "entryId" IS NOT NULL)
  );
CREATE UNIQUE INDEX "StockEntry_one_opening" ON "StockEntry" ("orgId","skuId","warehouseId") WHERE kind = 'OPENING';
COMMIT;
