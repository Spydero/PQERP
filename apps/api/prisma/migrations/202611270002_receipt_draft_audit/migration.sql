BEGIN;
ALTER TABLE "Audit" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0,
                    ADD COLUMN "changes" JSONB;
CREATE UNIQUE INDEX "Audit_receiptId_action_revision_key"
    ON "Audit" ("receiptId", "action", "revision");
DROP INDEX "Audit_receiptId_action_key";
COMMIT;
