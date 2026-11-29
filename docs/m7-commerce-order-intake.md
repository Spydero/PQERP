# M7 · Commerce order intake

**Status.** Implemented locally. New connections use warehouse and customer defaults and exact SKU matching. [First-checkout evidence](m7-acceptance.md#first-checkout-from-scratch--29-november-2026). The [acceptance and M8 handoff](m7-acceptance.md) records the direct WooCommerce webhook, standalone WooCommerce store, simulator results, workspace database recovery and outstanding Shopify development-store verification. Cutover policy approved on 29 November 2026.

**Planning decision · 29 November 2026.** Support Shopify and independent senders through the same draft workflow. Each pilot order uses one mapped PQERP warehouse. The selling platform supplies the commercial order. Warehouse staff review it in Sales. A user with sales confirmation rights confirms the draft, reserving available units through M3. The built-in Owner and Admin can confirm. The built-in Operator can review and ship reserved lines. Dispatch and invoice issuance follow M3 and M4. The pilot accountant maintains the statutory books in the existing accounting system and reconciles the operational records. Stock publication, automatic fulfilment, refunds, payouts and ledger synchronisation are candidates for later milestones.

**Webhook contract.** Publish a versioned order-created payload and a signed HTTPS example for custom storefronts and middleware. Each custom sender uses a signing credential scoped to its connection. Derive the organisation and store from the authorised connection. Document signature verification, responses and retries. Require stable external order and line IDs, customer and fulfilment references, SKU, quantity, unit, price and currency. The PQERP Shopify adapter verifies the native signature using the Shopify app secret, checks the source shop against its active installation and maps the payload into the same intake service. Other senders can implement the contract directly or supply an adapter for their native events. Both paths use the same mappings, review queue, audit history and Sales draft rules.

## Implementation sequence

1. Define the signed contract, connection lifecycle and external order identity. Store an operator-configured cutover instant per connection in UTC and retain the source creation time separately from delivery time.
2. Implement durable intake and shared mapping into the existing Sales draft workflow. Record processing outcomes and the source-to-draft link atomically with draft creation.
3. Deliver the Shopify adapter, the independent sender example, reconciliation checkpoints and an operator view for exceptions and replay. Apply the cutover rule on every entry path.

## Approved cutover rule

Automatically intake otherwise eligible orders created **at or after** the agreed instant. Route earlier open orders to individual reconciliation. A later edit, replay or delayed delivery preserves the order's original creation time. An absent or ambiguous creation time requires review. This protects existing reservations, partial shipments and invoices from being recorded twice.

## Acceptance

| Case | Expected evidence |
|---|---|
| Cutover across both connections | With cutoff T, deliver an earlier open order after T, deliver an order created exactly at T twice, and recover an order created after T through reconciliation. Expect one earlier order for manual review and one draft for each eligible new order. Repeat through replay and verify the same IDs and quantities. |
| Import and confirm | With seven mugs at Main, import an order for five. The linked draft shows the mapped customer, warehouse, SKU, unit, quantity, currency, price and external line identity. On hand is seven and reserved is zero. Confirm in Sales and verify seven on hand, five reserved and two available. Only native dispatch can issue stock. |
| Exceptions and authority | Unknown SKU, ambiguous customer or location, inactive warehouse, multi-location order or unsupported pricing puts the whole order in a visible exception queue. An authorised operator can correct a mapping and retry. Invalid signatures and cross-organisation access produce zero drafts. |
| Two independent senders | Send order 42 from a Shopify store and order 42 from a custom storefront using the documented contract. Expect two separately linked drafts. Replay each delivery and expect two drafts total. Verify isolation across organisations, including a valid custom signature sent to another connection and a delivery for an uninstalled Shopify shop. Both are rejected. |
| Interrupted intake | Acknowledge receipt after durable storage. Stop the worker before draft creation and again after creation but before the sender receives confirmation. Restart and replay. Expect a traceable final outcome and one draft. Rotate a custom credential and verify that the retired credential loses access while previously accepted orders retain their identity. |
| Commercial totals | Compare source quantities, unit prices, currency and totals to the amounts representable by Sales and billing. Include a discounted order with shipping and a paid-at-checkout order. Route unsupported charges, tax treatment or rounding differences to review before confirmation. The paid flag alone creates zero cash entries. |
| Recover a missing delivery | Suppress the webhook, fetch orders from Shopify through the Admin API using a resumable reconciliation checkpoint, then deliver the webhook late and replay concurrently. Verify one draft keyed by organisation, source connection and external order ID, one copy of each line and processing history linked to the result. Interrupt a paginated recovery and verify every order is accounted for after restart. |
| Changed or cancelled upstream | If recovery finds an order changed, fulfilled or cancelled in Shopify, surface the discrepancy for review before confirmation or dispatch. A stale delivery cannot reopen it or overwrite reviewed quantities. Verify the operator can trace the disposition and that replay creates zero extra reservations, shipments, invoices or payments. |

For custom senders, agree a source order list or replay feed and reconcile it against accepted order IDs. A webhook receiver alone cannot detect a delivery it never received. The first native connector uses the Shopify Admin API for this check. Shopify documents duplicate, missed and out-of-order deliveries. Recovery must also find an order for which PQERP has no delivery record. [Shopify webhook delivery and reconciliation](https://shopify.dev/docs/apps/build/webhooks)

Microsoft Business Central uses notifications to schedule order synchronisation and explicitly maps amounts such as shipping charges. For PQERP this supports durable background processing and checking imported amounts before staff commit stock. [Business Central order synchronisation](https://learn.microsoft.com/en-us/dynamics365/business-central/shopify/synchronize-orders)

## Verification and handoff

Run all acceptance cases, the [repository verification suites](../README.md#verification), type checks and build. Exercise a Shopify development store and an independent sender. Log revision, fixtures, expected and actual results, redacted screenshots, failures and remaining gaps in the [change notes](change-notes.md). Update the [database workflow map](database-workflows.md) alongside implementation. Hand the tested revision, contract version and replay procedure to the [pilot team](m8-pilot-and-release.md).

## Proposed expansion · 30 November 2026

**Agreed scope · 30 November 2026.** Build read-only commerce reconciliation and analytics for WooCommerce first. Live Shopify verification is deferred. The existing order-created webhook and v1 Sales draft workflow continue to operate. The new comparison process reads store data and writes its findings, checkpoints and audit evidence inside PQERP. The earlier suggestions to automatically correct ERP drafts or publish changes to the store are outside this delivery.

### Stage 1 implementation and audit plan

| Deliverable | Implementation | Acceptance example |
|---|---|---|
| Order reconciliation | Add optional read-only WooCommerce API access to the existing connection. Compare source orders with intake and Sales by store and stable order and line IDs. Support scheduled and manual scans with a resumable checkpoint. Show the last successful scan, failures and differences. Link operators to existing recovery and review actions. | A missed order appears as missing. Its delayed webhook resolves the difference. A store cancellation from five to three is shown beside the ERP quantity of five. Scanning alone leaves the draft and its reservations intact. |
| Demand and availability | In Operations, show pending draft demand separately from confirmed demand, reserved, awaiting stock, shipped and cancelled quantities. Filter by store, warehouse and SKU, with drill-down to the order. | Five pending units move to confirmed demand once on Sales confirmation. Partial cancellation reduces the outstanding quantity once. |
| Sales and payment analysis | Show ordered, cancelled, shipped, invoiced and collected amounts separately by currency. Identify store payment status and PQERP payment evidence separately. Apply existing report permissions. | A ₹500 COD checkout shows ₹500 ordered. Collected cash increases only when the collection is recorded. |
| Stock comparison | For mapped items with comparable warehouse coverage, show store quantity, calculated sellable quantity, difference and observation time. Flag unknown mappings, stale observations or unverified calculation assumptions. | Store quantity 8 and PQERP estimate 7 show a difference of one. Repeat the comparison and verify both stock balances retain their values. |

Keep scan outcomes traceable by store, time, source order, affected line and discrepancy. Repeated scans must preserve one current finding for the same discrepancy. Verify tenant isolation, denied report drill-down, interrupted scan recovery and handling of out-of-order data. Use a dedicated read-only credential for store comparisons. Before testing real Shopify data, verify granted permissions and use an isolated PQERP workspace. Historical coverage and comparable warehouse/stock rules must be visible when interpreting results.

**Deferred.** Store stock publication, tracking or fulfilment updates, customer-facing cancellations, refunds, and automatic application of source discrepancies to ERP documents require a separate scope decision. The stock comparison provides a preview for evaluating a possible future write. The M8 pilot retains its own release criteria. [Current verification](m7-acceptance.md) · [M8 plan](m8-pilot-and-release.md)

**Basis for the approach.** Zoho offers configurable WooCommerce order import, warehouse mapping and optional outbound stock sync. Business Central configures warehouse selection and stock calculation for publication. WooCommerce grants store read and write access through API credentials tied to a store user. This makes staged permissions practical while keeping one merchant-facing connection. [Zoho Inventory](https://www.zoho.com/en-fr/inventory/help/integrations/woo-commerce.html) · [Business Central](https://learn.microsoft.com/en-us/dynamics365/business-central/shopify/synchronize-inventory) · [WooCommerce permissions](https://woocommerce.com/document/woocommerce-rest-api/)
