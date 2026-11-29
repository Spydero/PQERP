ALTER TABLE "CommerceConnection" ADD COLUMN "defaultWarehouseId" TEXT;
ALTER TABLE "CommerceConnection" ADD CONSTRAINT "CommerceConnection_orgId_defaultWarehouseId_fkey"
  FOREIGN KEY ("orgId","defaultWarehouseId") REFERENCES "Warehouse"("orgId","id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;
