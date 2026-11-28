BEGIN;

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseLine" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "skuId" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(18,4) NOT NULL,
    "ordered" INTEGER NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,
    "cancelled" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PurchaseLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "effective" DATE NOT NULL,
    "reference" TEXT NOT NULL,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReceipt" (
    "receiptId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,

    CONSTRAINT "PurchaseReceipt_pkey" PRIMARY KEY ("receiptId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_orgId_id_key" ON "Supplier"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_orgId_name_key" ON "Supplier"("orgId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_orgId_id_key" ON "PurchaseOrder"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_orgId_reference_key" ON "PurchaseOrder"("orgId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseLine_orderId_position_key" ON "PurchaseLine"("orderId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseLine_orgId_orderId_id_key" ON "PurchaseLine"("orgId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_orgId_requestId_key" ON "Delivery"("orgId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_orgId_orderId_id_key" ON "Delivery"("orgId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReceipt_orgId_receiptId_key" ON "PurchaseReceipt"("orgId", "receiptId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReceipt_deliveryId_lineId_key" ON "PurchaseReceipt"("deliveryId", "lineId");

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_orgId_supplierId_fkey" FOREIGN KEY ("orgId", "supplierId") REFERENCES "Supplier"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_orgId_warehouseId_fkey" FOREIGN KEY ("orgId", "warehouseId") REFERENCES "Warehouse"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_orgId_orderId_fkey" FOREIGN KEY ("orgId", "orderId") REFERENCES "PurchaseOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_orgId_skuId_fkey" FOREIGN KEY ("orgId", "skuId") REFERENCES "Sku"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_orgId_orderId_fkey" FOREIGN KEY ("orgId", "orderId") REFERENCES "PurchaseOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_orgId_receiptId_fkey" FOREIGN KEY ("orgId", "receiptId") REFERENCES "Receipt"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_orgId_orderId_lineId_fkey" FOREIGN KEY ("orgId", "orderId", "lineId") REFERENCES "PurchaseLine"("orgId", "orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_orgId_orderId_deliveryId_fkey" FOREIGN KEY ("orgId", "orderId", "deliveryId") REFERENCES "Delivery"("orgId", "orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_quantities"
  CHECK (ordered > 0 AND received >= 0 AND cancelled >= 0 AND received <= ordered - cancelled AND price >= 0);
COMMIT;
