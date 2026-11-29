-- AlterTable
ALTER TABLE "SalesLine" ADD COLUMN     "externalLineId" TEXT;

-- CreateTable
CREATE TABLE "CommerceConnection" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "shop" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "cutover" TIMESTAMP(3) NOT NULL,
    "nonce" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "checkpoint" TIMESTAMP(3),
    "windowEnd" TIMESTAMP(3),
    "cursor" TEXT,

    CONSTRAINT "CommerceConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceMapping" (
    "connectionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "external" TEXT NOT NULL,
    "target" TEXT NOT NULL,

    CONSTRAINT "CommerceMapping_pkey" PRIMARY KEY ("connectionId","kind","external")
);

-- CreateTable
CREATE TABLE "CommerceOrder" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "external" TEXT NOT NULL,
    "created" TEXT,
    "snapshot" JSONB,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "reason" TEXT NOT NULL DEFAULT '',
    "conflict" BOOLEAN NOT NULL DEFAULT false,
    "draftId" TEXT,
    "retryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommerceConnection_shop_key" ON "CommerceConnection"("shop");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceConnection_orgId_id_key" ON "CommerceConnection"("orgId", "id");

-- CreateIndex
CREATE INDEX "CommerceOrder_status_retryAt_idx" ON "CommerceOrder"("status", "retryAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_orgId_draftId_key" ON "CommerceOrder"("orgId", "draftId");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceOrder_connectionId_external_key" ON "CommerceOrder"("connectionId", "external");

-- CreateIndex
CREATE INDEX "CommerceEvent_orderId_at_idx" ON "CommerceEvent"("orderId", "at");

-- AddForeignKey
ALTER TABLE "CommerceConnection" ADD CONSTRAINT "CommerceConnection_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceMapping" ADD CONSTRAINT "CommerceMapping_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "CommerceConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_orgId_connectionId_fkey" FOREIGN KEY ("orgId", "connectionId") REFERENCES "CommerceConnection"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceOrder" ADD CONSTRAINT "CommerceOrder_orgId_draftId_fkey" FOREIGN KEY ("orgId", "draftId") REFERENCES "SalesOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "CommerceEvent" ADD CONSTRAINT "CommerceEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommerceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
