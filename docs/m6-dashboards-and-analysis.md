# M6 · Dashboards and analysis

The approved planning baseline is commit `45ec083`, 29 November 2026. Implementation is pending. The pilot includes an early warning for low available stock by SKU and warehouse. The pilot also includes Orders shipped complete on first dispatch as an operational measure of split shipments. Track further plan decisions and implementation results in the log below.

## Planned reports and filters

Provide a Reports entry with Operations and Finance views. Start with searchable report tables. Each chart point or count opens the underlying rows with its filters intact. Derive totals and exports from the same report logic. Enforce the underlying organisation and module permissions on the server, including on counts, drill-downs and exports. See the [roadmap](plan.md) and [database workflow map](database-workflows.md).

| Report | Measures | Applicable filters |
|---|---|---|
| Stock position and movement | Current on hand, Returns Hold, reserved, available. Historical opening quantity, in, out and closing quantity by base unit. | SKU, warehouse, effective date or period, movement type and reference. Include inactive locations in history. Current reservations support current availability only. |
| Below minimum | Count SKU/warehouse pairs below their configured floor. Show warehouse, SKU, unit, available quantity, minimum, shortfall and authorised incoming PO detail. | Current, warehouse, SKU, below minimum. The organisation view lists the affected locations even when another warehouse has ample stock. |
| Fulfilment and incoming stock | Confirmed order lines with ordered, shipped or received, cancelled and outstanding quantities. Sales lines with outstanding units exceeding reservations appear in Needs stock. | Warehouse, SKU, customer or supplier, reference, order status. Label order-confirmation dates separately from shipment or receipt dates. |
| Orders shipped complete on first dispatch | Count each eligible order once. Show complete orders, eligible orders, percentage and the orders behind both counts. | First dispatch business date, fulfilment warehouse and customer. Preserve the whole order across SKU lines. |
| Cash and outstanding balances | External receipts and payments, closing Cash and Bank, receivables, payables and a separate current queue awaiting reconciliation. | Effective payment period, account, type and reference for cash. Party, balance cutoff and document for outstanding amounts. Match status filters the work queue. |
| Valuation and margin | M5 ending inventory at cost and period net sales, COGS and gross profit. Preserve signed cutoffs and forwarded differences. | Period, evidence cutoff, method and SKU detail. Label company-wide financial values when showing a warehouse's physical stock elsewhere. |

## Low-stock decision

Maintain an optional minimum in base units per organisation, SKU and warehouse. Flag a row when current available units (on hand less held and reserved) fall below that minimum. Equality clears the warning. An unset minimum means unconfigured. Open PO quantities provide purchasing context. The outstanding PO quantity stays separate until receipt posting. A high-demand SKU can have a higher minimum at the warehouse serving that demand. Start with a review list and manual thresholds.

Zoho flags items below a configured on-hand reorder level and exposes the count on its dashboard. Odoo supports location-specific rules based on forecast stock. PQERP uses the quantity a warehouse can promise now. [Zoho low-stock items](https://www.zoho.com/us/inventory/kb/items/item-low-stock.html) · [Odoo reordering rules](https://www.odoo.com/documentation/saas-18.4/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/reordering_rules.html)

## First-dispatch decision

Zoho's fulfilment-by-item report tracks progress across order stages. Oracle Retail reports the share of orders that can ship complete on their first shipment. IBM documents the percentage of purchase-order line quantity filled on the first shipment. These answer different questions. For a ten-unit sales order dispatched six then four, the final outstanding quantity is zero, the first dispatch covers 60% of that line, and the order fails a complete-first-dispatch test. [Zoho sales reports](https://www.zoho.com/us/inventory/help/reports/sales-reports.html) · [Oracle Retail fill-rate reports](https://docs.oracle.com/cd/F21615_01/oroms/pdf/191/cws_help/master/Fill_Rate_Reports/Fill_Rate_Reports.htm) · [IBM first-ship fill rate](https://www.ibm.com/support/pages/first-ship-fill-rate-quantity)

Include **Orders shipped complete on first dispatch** to measure how often fulfilment takes a single dispatch. A customer-requested split counts as a split and carries no judgement about service quality. Current backlog and fulfilment progress remain visible alongside this historical measure.

- Identify the first posted shipment for each confirmed order by recorded posting sequence. Group the order under that shipment’s effective business date. A later backdated shipment does not become the original dispatch.
- An order qualifies as complete when its first shipment covers the outstanding quantity on **every** sales line immediately before posting, after cancellations already recorded at that point. Match by order-line ID even when two lines share a SKU. An order awaiting its first dispatch stays in the backlog. A fully cancelled, never-shipped order contributes no dispatch.
- Divide complete orders by all eligible first-dispatched orders in the selection. Show the count as well as the percentage. With no eligible orders, display “No eligible first dispatches.” Identify legacy orders lacking reliable evidence separately, with an excluded count and reason.
- Preserve first-dispatch evidence against later cancellations, returns and corrections. Link subsequent reversals and use M3’s corrected quantities for current fulfilment. At implementation, verify whether posted shipment lines and dated audit evidence reconstruct the pre-dispatch quantities. Where necessary, capture the missing evidence atomically at the existing posting entry point, once per order. Retrying a dispatch must reproduce one observation.

## Milestone alignment

| Milestone | Ownership and handoff |
|---|---|
| M1–M2 | Read organisation-scoped stock movements and warehouse history. A threshold is a reporting setting. Editing it has zero effect on stock, reservations or warehouse count cutoffs. |
| M3 | Purchasing, reservations, cancellations, shipments, reversals and returns keep their existing posting rules. M6 reads confirmed lines and posted shipments. Needs stock is a current queue. Below minimum is an early warning. Neither creates a PO or allocates stock. [M3 workflows](m3-purchasing-and-sales.md) |
| M4–M5 | M4 remains the source for cash, outstanding balances and reconciliation; M5 supplies valuation, margin, evidence cutoffs and signed periods. Reuse source permissions for each report and export. [M4 Finance](m4-finance.md) · [M5 valuation](m5-inventory-valuation.md) |
| M7 | Shopify event selection, external SKU/location mappings, intake, retries and integration reconciliation belong to M7. M6 works from native records today. A future mapped event reaches reports through the same posted record as a manual transaction. Count its order and shipment once across webhook retries. |
| M8 | M6 verifies report arithmetic, permissions and drill-downs on isolated fixtures. Cross-milestone pilot and recovery checks remain in M8. |

## Implementation, verification and handoff

Start on a dedicated M6 branch after checking the working tree and applicable AGENTS.md instructions. Preserve existing work. Read the linked milestone plans, [permissions](permissions.md) and [project change notes](change-notes.md). Before editing, trace each metric from its posting service and database records through the API to the UI. Summarise the implementation sequence, then proceed using the agreed decisions.

Run every acceptance case below on an isolated database. Establish expected figures independently from fixtures or SQL, then compare the API, dashboard, source rows and export for the same selection. Check the signed November example at ₹600 stock and ₹400 COGS, followed by exactly one December adjustment of +₹24 stock and +₹16 COGS per method. Verify denied access across organisations and after role revocation. Exercise filter persistence, source navigation and return, retries, keyboard controls, and desktop and narrow-screen layouts in a browser.

For a failure, reproduce it, trace the first incorrect value from the database through the API and UI, fix its cause, and rerun the affected checks. Add regression coverage for defects found. On the final application tree, run the full API, PostgreSQL integration and browser suites including M1–M5 regressions, both TypeScript checks and the production build. Follow the [repository verification commands](../README.md#verification).

Before marking M6 complete, reconcile each acceptance case with recorded results. Update this log, the central roadmap and project change notes, plus the workflow map and permissions documentation wherever implementation changes them. In the handoff, include the tested branch and commit status, test counts, independent calculations, manual browser observations, a short UI walkthrough with expected figures, and anything unresolved.

## Build sequence and acceptance

1. Specify each report's unit, date basis, source records and grants. Add threshold storage, an authorised editing workflow and change history. Update the database workflow map with actual models and joins when implemented.
2. Implement report tables and drill-downs, then the Operations and Finance summaries, stock trend for one SKU and external cash-flow chart. Distinguish empty results, missing inputs and failed requests. Check exports against the displayed selection.
3. Test 10 on hand, two held and six reserved. With a minimum of three, show two available and a one-unit shortfall. Cover equality, unset minima, another warehouse holding surplus, open PO quantities and an organisation with no stock. Test company counts and warehouse drill-down against the same rows.
4. Test partial shipments and cancellations. Verify a ₹525 dispatch followed the next day by a ₹200 payment leaves ₹325 outstanding. A ₹200 internal transfer and its later match add zero external cash flow. Reconcile the November M5 close and December forwarded adjustments against the signed report. Exercise organisation isolation and denied summary, detail and export requests.
5. Test two multi-line orders first dispatched in the period. One ships complete and one ships six of ten units, then four later. Expect 1 of 2 complete (50%). Repeat with an intentional split, a cancellation before the first dispatch, a later cancellation, a return, a reversal, a retry and an unshipped order. Verify stable first-dispatch counts, updated current backlog, and an explained exclusion for missing historical evidence.

## Plan and implementation log

| Date | Change | Status |
|---|---|---|
| 29 Nov 2026 | Created the M6 planning file and recorded the pilot decision to include Below minimum alongside Needs stock. Documented competitor definitions and the pending first-shipment decision. | Planning only. Application implementation and acceptance runs are pending. |
| 29 Nov 2026 | Included Orders shipped complete on first dispatch. Defined the order cohort and drill-down, documented the split-frequency interpretation, and reconciled scope with M1–M8. | Planned. Verify historical evidence during implementation. |
| 29 Nov 2026 | Consolidated implementation, debugging, full regression testing and handoff requirements here for the implementation chat. | Documentation verified. M6 tests await implementation. |

Append dated decisions here when scope or formulas change. Record shipped behaviour, database changes, checks actually run and remaining gaps as implementation proceeds. Link significant updates from the [project change notes](change-notes.md).
