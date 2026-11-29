CREATE TABLE "StockMinimum" (
  "orgId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "skuId" TEXT NOT NULL,
  minimum INTEGER NOT NULL CHECK (minimum >= 0),
  PRIMARY KEY ("orgId","warehouseId","skuId"),
  FOREIGN KEY ("orgId","warehouseId") REFERENCES "Warehouse"("orgId",id) ON UPDATE CASCADE,
  FOREIGN KEY ("orgId","skuId") REFERENCES "Sku"("orgId",id) ON UPDATE CASCADE
);
