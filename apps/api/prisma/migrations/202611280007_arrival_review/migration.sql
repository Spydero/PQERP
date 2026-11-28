-- CreateTable
CREATE TABLE "ArrivalReview" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "effective" DATE NOT NULL,
    "arrivalTime" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "decision" TEXT,
    "reason" TEXT,
    "deliveryId" TEXT,

    CONSTRAINT "ArrivalReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArrivalReview_orgId_orderId_idx" ON "ArrivalReview"("orgId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "ArrivalReview_orgId_requestId_key" ON "ArrivalReview"("orgId", "requestId");

-- AddForeignKey
ALTER TABLE "ArrivalReview" ADD CONSTRAINT "ArrivalReview_orgId_orderId_fkey" FOREIGN KEY ("orgId", "orderId") REFERENCES "PurchaseOrder"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

