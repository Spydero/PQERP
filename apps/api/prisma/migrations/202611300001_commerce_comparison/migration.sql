-- CreateTable
CREATE TABLE "CommerceScan" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "started" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished" TIMESTAMP(3),
    "phase" TEXT NOT NULL DEFAULT 'orders',
    "page" INTEGER NOT NULL DEFAULT 1,
    "variationParents" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "failure" TEXT,
    "due" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommerceObservation" (
    "scanId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "external" TEXT NOT NULL,
    "observed" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "facts" JSONB NOT NULL,

    CONSTRAINT "CommerceObservation_pkey" PRIMARY KEY ("scanId","kind","external")
);

-- CreateIndex
CREATE INDEX "CommerceScan_connectionId_started_idx" ON "CommerceScan"("connectionId", "started");

-- AddForeignKey
ALTER TABLE "CommerceScan" ADD CONSTRAINT "CommerceScan_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "CommerceConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommerceObservation" ADD CONSTRAINT "CommerceObservation_scanId_fkey" FOREIGN KEY ("scanId") REFERENCES "CommerceScan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "CommerceScan_one_active" ON "CommerceScan" ("connectionId") WHERE finished IS NULL;
