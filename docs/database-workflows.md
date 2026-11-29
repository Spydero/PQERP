# Database workflows

Use this map to trace a screen or report to its stored evidence. Scope joins by organisation. In particular, interpret a Finance portion's source according to its document kind. The [Prisma schema](../apps/api/prisma/schema.prisma) defines the models and relations. The [SQL migrations](../apps/api/prisma/migrations) also define defaults, triggers, views and protections that Prisma types alone cannot show.

## Operational records through M5

| Workflow | Records and joins | Posting effect and evidence |
|---|---|---|
| Account, organisation and access | `User`, `Account`, `Session` and `Verification` support identity. `Member` links a user and organisation and can reference an `AccessRole`. `Organization` owns the currency and business timezone. | When an Owner creates staff with a named role, the same transaction sets the new membership’s `accessRoleId` and records the staff creation and role assignment in `Audit`. The API resolves membership and effective grants for the request. Role definitions, assignments and approval-rule changes have actor-attributed `Audit` entries. See [permissions](permissions.md). |
| Catalog and locations | `Sku.productId → Product.id`. SKU codes are unique within an organisation. Stock documents reference the SKU and `Warehouse`. | Source documents retain their base unit and warehouse. Deactivation preserves location history. |
| Receive a purchase | `PurchaseOrder → PurchaseLine`; `Delivery` groups a posting. `PurchaseReceipt` joins the delivery and order line to `Receipt.id`. Direct receipts start at `Receipt`. `Movement.receiptId → Receipt.id`. | Read signed units from the movement, unit cost and currency from the receipt, effective date from `received`, evidence time from `postedAt`. `Delivery` has a unique organisation/request key. `ArrivalReview` retains after-count arrival evidence and the resulting delivery link. |
| Sell and dispatch | `Customer → SalesOrder → SalesLine`. `ShipmentLine` links a shipment and sales line to an `Issue`. `Movement.issueId → Issue.id`. Native `FinanceDocument.shipmentId` identifies the dispatch and its invoice portions reference the sales lines. | Reservation changes availability. Dispatch creates the stock issue. M5 uses the issue date and posting time for COGS and the matched invoice line's tax-exclusive amount for management revenue. Missing tax-exclusive evidence flags incomplete revenue. |
| Direct issue and internal transfer | A direct `Issue` supplies the reason. `Movement.transferId` joins each transfer leg to one `Transfer` with source and destination warehouses. | Direct consumption is reported separately from sales COGS. Both transfer legs contribute to location quantities, with zero company-wide value change. |
| Opening, count, adjustment and reversal | `StockEntry` stores kind, SKU, warehouse, effective date, recording time, actor and optional unit cost. Resulting movements reference `entryId`. A reversal's `Movement.originalId` identifies the corrected movement. | Read signed quantity changes from movements. A count cutoff applies to that SKU and warehouse. Reversing a transfer retains links to both original legs. Missing usable opening cost blocks valuation close. |
| Customer and supplier returns | `GoodsReturn.sourceId → Movement.id`. `StockEntry.returnId → GoodsReturn.id` links receipt into hold, release, disposal or supplier dispatch. `FinanceDocument.returnId` links a related commercial credit. | The customer return restores original issue cost. Hold release changes availability and has zero net quantity. Disposal recognises loss. A supplier return moves stock, while its linked goods credit settles the returned portion. |
| Billing and adjustments | `FinanceProfile` and `TaxCode` supply configuration. `FinanceDocument` holds kind, effective date, posting time and snapshot. `FinancePortion.documentId` identifies its parent. For a supplier bill, `sourceId` on the portion identifies the receipt. For a supplier credit it identifies the original bill portion. | The portion holds matched units and original evidence, including charge and tax components. The posted document and its portions are the inputs to the M5 projection described below. |
| Cash, approval and matching | `CashEntry.documentId` links a posted cash leg to its document. `FinanceReview.documentId` links its approval and `CashMatch.documentId` links reconciliation evidence. | Cash balances come from posted cash legs. Supplier payment, customer receipt and bank matching add zero inventory value or recognised sales. See [M4 Finance](m4-finance.md). |

## Valuation, source trace and close

1. **Read the stock history.** The report selects posted source records through the business date and evidence timestamp. The history loader combines effective date, movement posting order, timestamps, same-day dependencies and stable IDs. Legacy movements can have a null posting order. Ambiguous sequences generate a close blocker. Hold releases enter the history even though they have no movement. [History loader](../apps/api/src/modules/valuation/history.ts)
2. **Find the supplier difference.** The `valuation_supplier_post` trigger fires when a bill or credit first acquires a posting timestamp. The `valuation_supplier_portions` view resolves the receipt and amount. It also supplied the migration backfill. `ValuationAdjustment.portionId` is the primary key and references the original portion. The row retains the receipt, document, effective date, posting timestamp and incremental difference. A null difference identifies missing evidence. [Adjustment migration](../apps/api/prisma/migrations/202611290003_valuation_adjustments/migration.sql)
3. **Calculate both methods.** For an open report, the API computes FIFO layers and the moving-average pool from the same history. A trace compares the relevant SKU before and after one supplier portion. A report refresh or JSON export reads the calculation without writing another adjustment. [Cost calculation](../apps/api/src/modules/valuation/cost.ts) · [Report and portion trace](../apps/api/src/modules/valuation/report.ts)
4. **Sign and reconcile.** The close endpoint checks authority, the preview version and blocking notices. `ValuationClose` is keyed by `(orgId, through)` and stores `closedBy`, `closedAt`, `evidenceAt` and the signed JSON report. The database protects the snapshot against updates and deletes. An identical close retry returns the stored result. Later reports compare replay through the signed boundary against that snapshot. The day after the boundary is the adjustment date. A subsequent close captures that reconciliation in its own snapshot. [Close migration](../apps/api/prisma/migrations/202611290001_valuation/migration.sql) · [Finance routes](../apps/api/src/modules/finance/routes.ts)

To trace one adjustment from a report, use its portion ID and organisation ID as parameters. This read returns the supplier evidence and original receipt movement together.

```sql
SELECT a."portionId", d.kind, d.reference, a.effective, a."postedAt",
       r.id AS receipt_id, r.cost AS receipt_unit_cost,
       p.quantity AS matched_units, a.difference, m.id AS movement_id
FROM "ValuationAdjustment" a
JOIN "FinanceDocument" d ON (d."orgId", d.id) = (a."orgId", a."documentId")
JOIN "FinancePortion" p ON (p."orgId", p.id) = (a."orgId", a."portionId")
JOIN "Receipt" r ON (r."orgId", r.id) = (a."orgId", a."receiptId")
JOIN "Movement" m ON m."receiptId" = r.id
WHERE a."orgId" = $1 AND a."portionId" = $2;
```

For a signed total, use the snapshot selected by organisation and report date. For the actions recorded by Roles & approvals, use the organisation's access-related audit entries. Successful valuation reads and exports currently have no dedicated audit event.
