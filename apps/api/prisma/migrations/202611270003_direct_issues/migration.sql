BEGIN;

CREATE TYPE "IssueReason" AS ENUM ('DISPLAY_SAMPLE', 'INTERNAL_USE', 'OTHER');

CREATE TABLE "Issue" (
    "id" TEXT PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
    "unit" TEXT NOT NULL,
    "issued" DATE NOT NULL,
    "reason" "IssueReason" NOT NULL,
    "note" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
    "postedAt" TIMESTAMP(3),
    CHECK ("reason" <> 'OTHER' OR length(btrim("note")) > 0),
    CONSTRAINT "Issue_orgId_warehouseId_fkey" FOREIGN KEY ("orgId", "warehouseId")
        REFERENCES "Warehouse"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Issue_orgId_skuId_fkey" FOREIGN KEY ("orgId", "skuId")
        REFERENCES "Sku"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Issue_orgId_id_key" ON "Issue" ("orgId", "id");
CREATE INDEX "Issue_orgId_skuId_warehouseId_issued_idx" ON "Issue" ("orgId", "skuId", "warehouseId", "issued");

ALTER TABLE "Movement"
    DROP CONSTRAINT "Movement_quantity_check",
    ALTER COLUMN "receiptId" DROP NOT NULL,
    ADD COLUMN "issueId" TEXT,
    ADD CONSTRAINT "Movement_issueId_fkey" FOREIGN KEY ("issueId")
        REFERENCES "Issue"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Movement_source_sign_check" CHECK (
        ("receiptId" IS NOT NULL AND "issueId" IS NULL AND quantity > 0) OR
        ("issueId" IS NOT NULL AND "receiptId" IS NULL AND quantity < 0)
    );
CREATE UNIQUE INDEX "Movement_issueId_key" ON "Movement" ("issueId");

ALTER TABLE "Audit"
    ADD COLUMN "issueId" TEXT,
    ADD CONSTRAINT "Audit_orgId_issueId_fkey" FOREIGN KEY ("orgId", "issueId")
        REFERENCES "Issue"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Audit_document_check" CHECK ("receiptId" IS NULL OR "issueId" IS NULL);
CREATE UNIQUE INDEX "Audit_issueId_action_revision_key" ON "Audit" ("issueId", "action", "revision");

COMMIT;
