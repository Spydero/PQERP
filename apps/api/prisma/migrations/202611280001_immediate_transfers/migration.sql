BEGIN;

CREATE UNIQUE INDEX "Warehouse_org_name_key" ON "Warehouse" ("orgId", lower(btrim(name)));

CREATE TABLE "Transfer" (
    id TEXT PRIMARY KEY,
    "orgId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "skuId" TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    transferred DATE NOT NULL,
    "creatorId" TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    "postedAt" TIMESTAMP(3),
    CHECK ("sourceId" <> "destinationId"),
    FOREIGN KEY ("orgId","sourceId") REFERENCES "Warehouse"("orgId",id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY ("orgId","destinationId") REFERENCES "Warehouse"("orgId",id) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY ("orgId","skuId") REFERENCES "Sku"("orgId",id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Transfer_orgId_id_key" ON "Transfer" ("orgId",id);
CREATE INDEX "Transfer_orgId_skuId_sourceId_transferred_idx" ON "Transfer" ("orgId","skuId","sourceId",transferred);
CREATE INDEX "Transfer_orgId_skuId_destinationId_transferred_idx" ON "Transfer" ("orgId","skuId","destinationId",transferred);

ALTER TABLE "Movement"
    ADD COLUMN "transferId" TEXT REFERENCES "Transfer"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    DROP CONSTRAINT "Movement_source_sign_check",
    ADD CONSTRAINT "Movement_source_sign_check" CHECK (
        num_nonnulls("receiptId","issueId","transferId") = 1 AND quantity <> 0
        AND ("receiptId" IS NULL OR quantity > 0)
        AND ("issueId" IS NULL OR quantity < 0)
    );
CREATE UNIQUE INDEX "Movement_transfer_leg_key" ON "Movement" ("transferId", (quantity > 0)) WHERE "transferId" IS NOT NULL;

ALTER TABLE "Audit"
    ADD COLUMN "transferId" TEXT,
    ADD FOREIGN KEY ("orgId","transferId") REFERENCES "Transfer"("orgId",id) ON DELETE RESTRICT ON UPDATE CASCADE,
    DROP CONSTRAINT "Audit_document_check",
    ADD CONSTRAINT "Audit_document_check" CHECK (num_nonnulls("receiptId","issueId","transferId") <= 1);
CREATE UNIQUE INDEX "Audit_transferId_action_revision_key" ON "Audit" ("transferId",action,revision);
COMMIT;
