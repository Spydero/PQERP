# M11 · Missing suppliers cause server errors in two settings forms

**Fixed locally 18 December 2026 · Medium priority suggested** · 16 December 2026 · [Review and test environment](../2026-12-16-replenishment.md)

## Reproduction on `95b870c`

As an Owner, use an active warehouse and a valid SKU with no supplier settings. Send each body separately to `PUT /api/inventory/reports/replenishment/supplier`, replacing the warehouse and SKU placeholders with IDs from the same organisation. Leave the supplier ID unresolved.

**Warehouse preference**

```json
{"warehouseId":"<warehouse>","skuId":"<sku>","supplierId":"missing","previous":null}
```

**Supplier rules**

```json
{"skuId":"<sku>","supplierId":"missing","minimum":3,"multiple":2,"previous":{"minimum":0,"multiple":1}}
```

Both requests returned HTTP 500 with “Request failed.” PostgreSQL rejected the missing reference and Prisma logged `P2003` for each [settings write](https://github.com/Spydero/PQERP/blob/95b870cc8bd84afc9fe62864c1c717e7e53b316a/apps/api/src/modules/replenishment/models/procurement.ts#L47-L75).

## Checks for the fix

- [x] Return a clear client error such as HTTP 404 for a missing supplier in either form. Give the same response for a supplier outside the organisation.
- [x] Check missing and out-of-scope SKU references too. Verify rejected requests leave settings and audit history unchanged.
- [x] Verify valid edits, clearing a preference, stale edit conflicts and permission checks still work.

Reproduced on `5c2c549` and verified on `a199b17`. [Verification and release limits](../../m11-replenishment-and-procurement-planning.md#verification-and-release-record)
