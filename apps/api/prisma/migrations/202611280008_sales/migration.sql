-- AlterEnum
ALTER TYPE "IssueReason" ADD VALUE 'CUSTOMER_SHIPMENT';

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesOrder" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "SalesOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesLine" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "skuId" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(18,4) NOT NULL,
    "ordered" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "shipped" INTEGER NOT NULL DEFAULT 0,
    "cancelled" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SalesLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "effective" DATE NOT NULL,
    "reference" TEXT NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentLine" (
    "issueId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,

    CONSTRAINT "ShipmentLine_pkey" PRIMARY KEY ("issueId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_orgId_id_key" ON "Customer"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_orgId_name_key" ON "Customer"("orgId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_orgId_id_key" ON "SalesOrder"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_orgId_reference_key" ON "SalesOrder"("orgId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "SalesLine_orderId_position_key" ON "SalesLine"("orderId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "SalesLine_orgId_orderId_id_key" ON "SalesLine"("orgId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orgId_requestId_key" ON "Shipment"("orgId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orgId_orderId_id_key" ON "Shipment"("orgId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentLine_orgId_issueId_key" ON "ShipmentLine"("orgId", "issueId");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentLine_shipmentId_lineId_key" ON "ShipmentLine"("shipmentId", "lineId");

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_orgId_customerId_fkey" FOREIGN KEY ("orgId", "customerId") REFERENCES "Customer"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_orgId_warehouseId_fkey" FOREIGN KEY ("orgId", "warehouseId") REFERENCES "Warehouse"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesLine" ADD CONSTRAINT "SalesLine_orgId_orderId_fkey" FOREIGN KEY ("orgId", "orderId") REFERENCES "SalesOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesLine" ADD CONSTRAINT "SalesLine_orgId_skuId_fkey" FOREIGN KEY ("orgId", "skuId") REFERENCES "Sku"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orgId_orderId_fkey" FOREIGN KEY ("orgId", "orderId") REFERENCES "SalesOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentLine" ADD CONSTRAINT "ShipmentLine_orgId_issueId_fkey" FOREIGN KEY ("orgId", "issueId") REFERENCES "Issue"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentLine" ADD CONSTRAINT "ShipmentLine_orgId_orderId_lineId_fkey" FOREIGN KEY ("orgId", "orderId", "lineId") REFERENCES "SalesLine"("orgId", "orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentLine" ADD CONSTRAINT "ShipmentLine_orgId_orderId_shipmentId_fkey" FOREIGN KEY ("orgId", "orderId", "shipmentId") REFERENCES "Shipment"("orgId", "orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SalesLine" ADD CONSTRAINT "SalesLine_quantities" CHECK (
  ordered > 0 AND reserved >= 0 AND shipped >= 0 AND cancelled >= 0
  AND reserved::bigint + shipped + cancelled <= ordered
);
