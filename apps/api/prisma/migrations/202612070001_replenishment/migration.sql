-- Missing rows are disabled. Existing M6 minima remain independent.
CREATE TABLE "ReplenishmentPolicy" (
  "orgId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "skuId" TEXT NOT NULL,
  kind TEXT NOT NULL,
  "reorderLevel" INTEGER,
  target INTEGER,
  quantity INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY ("orgId","warehouseId","skuId"),
  FOREIGN KEY ("orgId","warehouseId") REFERENCES "Warehouse"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY ("orgId","skuId") REFERENCES "Sku"("orgId",id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CHECK (CASE kind
    WHEN 'target' THEN "reorderLevel" IS NOT NULL AND "reorderLevel" >= 0
      AND target IS NOT NULL AND target >= "reorderLevel" AND quantity IS NULL
    WHEN 'fixed' THEN "reorderLevel" IS NOT NULL AND "reorderLevel" >= 0
      AND quantity IS NOT NULL AND quantity > 0 AND target IS NULL
    ELSE kind IN ('disabled','demand') AND "reorderLevel" IS NULL AND target IS NULL AND quantity IS NULL
  END)
);
