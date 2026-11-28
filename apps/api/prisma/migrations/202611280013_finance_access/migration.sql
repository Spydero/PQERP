-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "allowSoleOwner" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "transferReviewAmount" DECIMAL(32,2);

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "accessRoleId" TEXT;

-- CreateTable
CREATE TABLE "AccessRole" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rights" TEXT[],
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "AccessRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceReview" (
    "documentId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceReview_pkey" PRIMARY KEY ("documentId")
);

-- CreateTable
CREATE TABLE "CashMatch" (
    "documentId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "statementRef" TEXT NOT NULL,
    "cashRef" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "CashMatch_pkey" PRIMARY KEY ("documentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessRole_orgId_id_key" ON "AccessRole"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AccessRole_orgId_name_key" ON "AccessRole"("orgId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceReview_orgId_documentId_key" ON "FinanceReview"("orgId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "CashMatch_orgId_documentId_key" ON "CashMatch"("orgId", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "CashMatch_orgId_statementRef_key" ON "CashMatch"("orgId", "statementRef");

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_orgId_accessRoleId_fkey" FOREIGN KEY ("orgId", "accessRoleId") REFERENCES "AccessRole"("orgId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AccessRole" ADD CONSTRAINT "AccessRole_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceReview" ADD CONSTRAINT "FinanceReview_orgId_documentId_fkey" FOREIGN KEY ("orgId", "documentId") REFERENCES "FinanceDocument"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashMatch" ADD CONSTRAINT "CashMatch_orgId_documentId_fkey" FOREIGN KEY ("orgId", "documentId") REFERENCES "FinanceDocument"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Member" ADD CHECK ("accessRoleId" IS NULL OR role = 'Operator');
ALTER TABLE "Organization" ADD CHECK ("transferReviewAmount" > 0);
CREATE UNIQUE INDEX access_role_folded_name ON "AccessRole" ("orgId", lower(name));
