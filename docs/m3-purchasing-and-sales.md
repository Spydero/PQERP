# M3 plan — purchasing and sales

**Status: proposed for the pilot.** Start with one supplier, one purchase order and two partial receipts. Each subsequent slice has its own acceptance scenario. M1/M2 are the compatibility baseline. The existing permissions matrix describes shipped behavior. [Roadmap](plan.md#3-roadmap-and-acceptance-criteria) · [Current permissions](permissions.md) · [Baseline walkthrough](../screenshots/README.md)

## 1. Purchase orders and receiving

**Recommended workflow.** Give each supplier an organization-scoped identity. A purchase order has a supplier, a receiving warehouse, an order reference and one or more uniquely identified lines. Each line identifies its SKU, ordered quantity, unit and agreed price. Drafting or confirming it creates zero stock movements. On a confirmed PO, **Receive items** shows ordered, previously received, receiving now and remaining quantities side by side. Default the inventory cost from the order and let the receiver verify the actual cost under the existing receipt convention. A posted delivery records the quantities and costs actually received.

**Why.** Several deliveries can fulfill one order, and one delivery can contain several SKUs. A header status alone cannot explain which item is missing. Use the original order-line ID even if the same SKU appears twice. Derive open quantity per line from ordered less fulfilled less cancelled, correcting fulfillment for linked reversals. Permit a reasoned cancellation of an open remainder. Reject over-receipt for the pilot. Preserve confirmed quantities and audit subsequent changes. Zoho demonstrates partial receipt from the PO and cancellation of eligible remaining quantities. [Zoho purchase receives](https://www.zoho.com/us/inventory/kb/purchase-order/po-receives.html) · [Zoho purchase orders](https://www.zoho.com/us/inventory/help/purchase-orders/purchase-order-creation.html)

**First acceptance run.** Order 10 blue mugs at INR 125 each and 5 kraft notebooks at INR 45 each into an empty Main. Receive 6 mugs and all 5 notebooks together. Stock is 6 and 5, and the PO shows 4 and 0 open. Retry the same delivery and verify identical IDs, balances and history. Receive the last 4 mugs and verify the PO closes. From each movement, navigate to the delivery and its PO line. In a separate run, cancel the outstanding 4 and verify zero additional movement.

## 2. Sales orders, reservations and shipping

Create customers and multi-line sales orders with a fulfillment warehouse. Show on-hand, reserved, available and outstanding demand separately. A draft makes no promise. On confirmation, reserve up to the quantity available per SKU and warehouse. Show the shortfall on the order. After replenishment, let staff allocate the remainder explicitly so the choice between waiting customers is visible. Odoo also offers manual and scheduled reservation. Confirmation is the recommended pilot default because warehouse staff see commitments before issuing or transferring the same stock. [Odoo reservation methods](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html)

Post a shipment against reserved order lines. In the same transaction, consume the reservation, post the stock issue and reduce the open order quantity. Record the shipment as customer fulfillment with its own source identity. Keep the M1 direct issue reasons meaningful for samples and internal use. For partial cancellations, cancel unreserved demand first, then release only the reservation needed. SAP exposes open quantities on document lines, and Zoho allows cancellation of eligible outstanding quantities. [SAP Business One sales document lines](https://help.sap.com/docs/SAP_BUSINESS_ONE/68a2e87fb29941b5bf959a184d9c6727/4e50f321509b43e5bced171b8513e4de.html) · [Zoho sales order actions](https://www.zoho.com/us/inventory/help/sales-orders/other-actions.html)

| Acceptance scenario for mugs at Main | On hand | Reserved | Available | Order still open |
|---|---:|---:|---:|---:|
| Start with 7 | 7 | 0 | 7 | — |
| Confirm an order for 5 | 7 | 5 | 2 | 5 |
| Ship 3 | 4 | 2 | 2 | 2 |
| Cancel the remaining 2 | 4 | 0 | 4 | 0 |
| Receive 1 saleable customer return | 5 | 0 | 5 | 0 |

Also test an order for 10 against 7 on hand, two confirmations racing for the last unit, and a shipment racing with cancellation. Link the order, shipment and movement in both directions. Verify a repeated shipment posts once.

## 3. Returns and posting mistakes

A customer return references a posted shipment line. A supplier return references a posted receipt line. Cap returns at the fulfilled quantity still eligible after previous returns and corrections. Record a reason, physical quantity, warehouse and effective date. A customer return increases saleable stock when accepted back in saleable condition. A supplier return decreases stock when dispatched. Before enabling damaged returns, agree how staff segregate them from saleable stock. An authorization alone moves zero units. M4 owns credits and refunds.

Keep a fulfilled order closed after a genuine return by default. Create a linked replacement order if another delivery is promised. SAP Business One allows reopening to be configurable. An explicit replacement makes the new promise visible. Zoho distinguishes a return request from actually receiving the goods. [SAP Business One document settings](https://help.sap.com/docs/SAP_BUSINESS_ONE/68a2e87fb29941b5bf959a184d9c6727/45071a63f61941dee10000000a1553f6.html) · [Zoho sales returns](https://www.zoho.com/us/inventory/help/sales-returns/sales-returns-overview.html)

For an erroneous order-linked posting, extend the existing **Reverse** action. Correct the original movement and the corresponding fulfilled quantity atomically. Reopen the affected quantity unless it was explicitly cancelled. For a reversed shipment, re-evaluate reservation availability under the same lock. Block reversal when dependent returns would exceed the corrected fulfillment and identify the dependent document. Verify partial returns, duplicate attempts and linked reversals in both directions.

## Compatibility and rollout

| Existing behavior | Protection to implement and verify |
|---|---|
| Receive stock and issue stock directly | Keep the existing buttons, routes, payloads, costs, permissions and links usable without a supplier, customer or order. Historical documents remain readable with their IDs and audit history. |
| Single-SKU receipts and issues | Prefer additive order, line and fulfillment records. Existing receipt and issue movement references are unique. For purchasing, group the existing single-line receipts under a delivery and post them in one database transaction. Reuse the stock-posting logic within that transaction. Do not loop over independent HTTP posts. No second stock ledger. Verify rollback when any line or audit write fails. [Current schema](../apps/api/prisma/schema.prisma) |
| Transfers, direct issues and corrections | Check current reservations for every stock-decreasing path as well as existing historical nonnegative-balance checks. Reuse deterministic warehouse/SKU locking for multi-line operations. A count can establish a genuine shortage. If it leaves 4 on hand against 5 reserved, flag a shortage of 1, block further allocation and resolve the promises before shipping affected units. |
| Count dates, reversals and history | Apply existing per-SKU/warehouse count cutoffs to all physical postings, including returns. Keep the effective business date and server timestamp. Date-filtered on-hand continues to come from posted movements. Label reservations as current unless a historical reservation view is explicitly implemented. |
| Warehouse deactivation | Check open order quantities assigned to the warehouse, active reservations and pending physical returns as each feature lands. Closed or fully cancelled documents retain their links. Test closure concurrently with new work. |
| Roles and organization boundaries | Proposed defaults: Operators prepare orders and post ordinary receipts and shipments. Owners/Admins confirm purchase commitments, authorize returns and cancel confirmed remainders. Recommend Owner/Admin sales confirmation initially. Decide delegation with the pilot before sales implementation. Enforce permissions server-side on writes and retries, and scope all partners, orders and document links to one organization. Update the permissions matrix as features ship. |
| Upgrade and release evidence | Run migrations on a populated copy, compare pre/post balances, historical links, record counts and restricted database grants. Rerun existing browser, API and PostgreSQL suites and the seven-mug transfer and reversal. Add slice-specific concurrency and rollback tests, TypeScript checks, production build and screenshots. Log before/after results in the central plan. |

## Standards and limits of the references

- **NIST SP 800-53 Rev. 5.** AC-5 and AC-6 inform the allocation of purchasing and fulfillment authority. AU-3, AU-8 and AU-9 inform event content, timestamps and protection of the audit trail. Record actor, organization, source line, action, time and reasons for exceptions. The company chooses its approval roles and thresholds. [NIST control catalog](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final)
- **GS1 EPCIS 2.0.** The distinction between event time and record time supports the existing effective-date and posting-time design. Preserve links from the business transaction to the physical movement. External EPCIS exchange would require explicit event mapping and conformance work. [GS1 ObjectEvent definitions](https://ref.gs1.org/epcis/ObjectEvent)
- **RFC 9110 §9.2.2.** Idempotence describes repeating a request with the same intended effect. For posting via POST, implement this guarantee in PQERP using an organization-scoped operation identity, payload/revision checks and an atomic transaction. Return the recorded result for an authorized exact retry. [HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)
- Reservation timing, partial receipt, return reopening and the role matrix are workflow choices informed by ERP practice. Capture receipt unit cost and currency under the existing policy. Billing, tax documents and refunds belong to M4, and formal valuation and COGS to M5. [Existing accounting scope](plan.md#valuation-and-cash)

## Pilot decisions by slice

| Decide before | Recommended starting point | What would change it |
|---|---|---|
| Purchasing | One receiving warehouse per order, partial receipt allowed, whole units, organization currency, Owner/Admin confirmation | A supplier delivers one order to several warehouses, sells by case, or requires a buyer approval threshold. |
| Sales | Reserve on confirmation, allow visible waiting demand, explicitly allocate new supply | The pilot guarantees full delivery on confirmation, needs ship-date priority or delegates sales confirmation to Operators. |
| Returns | Link each return to its fulfillment, record condition, create replacements explicitly | Damaged goods require inspection or quarantine, or the pilot always replaces a specific class of return. |
| Units and bundles | Add only for a demonstrated buying or selling workflow. For cases, verify 2 × 6 posts 12 base units and preserve the conversion on the document. For kits, decide assembly in advance versus picking components at shipment. | A pilot order requires cases or kits. If included, verify partial fulfillment, returns and component traceability before closing that slice. |

**Handoff.** Begin with slice 1 after confirming its pilot assumptions. Deliver and verify that slice before adding sales reservations. Record any changed default here and link the corresponding implementation and test evidence from the central plan.
