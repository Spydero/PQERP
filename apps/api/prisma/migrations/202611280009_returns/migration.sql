-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EntryKind" ADD VALUE 'CUSTOMER_RETURN';
ALTER TYPE "EntryKind" ADD VALUE 'SUPPLIER_RETURN';
ALTER TYPE "EntryKind" ADD VALUE 'HOLD_RELEASE';
ALTER TYPE "EntryKind" ADD VALUE 'HOLD_DISPOSAL';

-- AlterTable
ALTER TABLE "StockEntry" ADD COLUMN     "holdDelta" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "returnId" TEXT;

-- CreateTable
CREATE TABLE "GoodsReturn" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AUTHORIZED',

    CONSTRAINT "GoodsReturn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GoodsReturn_orgId_sourceId_idx" ON "GoodsReturn"("orgId", "sourceId");

-- CreateIndex
CREATE INDEX "GoodsReturn_orgId_warehouseId_status_idx" ON "GoodsReturn"("orgId", "warehouseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReturn_orgId_id_key" ON "GoodsReturn"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReturn_orgId_requestId_key" ON "GoodsReturn"("orgId", "requestId");

-- AddForeignKey
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_orgId_returnId_fkey" FOREIGN KEY ("orgId", "returnId") REFERENCES "GoodsReturn"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReturn" ADD CONSTRAINT "GoodsReturn_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReturn" ADD CONSTRAINT "GoodsReturn_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Movement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GoodsReturn" ADD CHECK (quantity > 0 AND status IN ('AUTHORIZED','POSTED','CANCELLED'));
CREATE INDEX "StockEntry_held_by_day" ON "StockEntry" ("orgId","warehouseId","skuId",effective) WHERE "holdDelta" <> 0;
