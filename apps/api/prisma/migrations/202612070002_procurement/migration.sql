CREATE TABLE "SupplierPreference" (
  "orgId" TEXT NOT NULL, "warehouseId" TEXT NOT NULL, "skuId" TEXT NOT NULL, "supplierId" TEXT NOT NULL,
  PRIMARY KEY ("orgId","warehouseId","skuId"),
  FOREIGN KEY ("orgId","warehouseId") REFERENCES "Warehouse"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY ("orgId","skuId") REFERENCES "Sku"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY ("orgId","supplierId") REFERENCES "Supplier"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE TABLE "SupplierConstraint" (
  "orgId" TEXT NOT NULL, "skuId" TEXT NOT NULL, "supplierId" TEXT NOT NULL,
  minimum INTEGER NOT NULL CHECK (minimum >= 0), multiple INTEGER NOT NULL CHECK (multiple > 0),
  PRIMARY KEY ("orgId","skuId","supplierId"),
  FOREIGN KEY ("orgId","skuId") REFERENCES "Sku"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY ("orgId","supplierId") REFERENCES "Supplier"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE TABLE "PlanningSubmission" (
  "orgId" TEXT NOT NULL REFERENCES "Organization"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "requestId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "payloadHash" TEXT NOT NULL, drafts JSONB NOT NULL,
  PRIMARY KEY ("orgId","requestId")
);
