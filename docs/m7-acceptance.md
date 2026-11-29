# M7 acceptance and M8 handoff

The [30 November full regression](#sales-and-intake-ui-regression--30-november-2026) covers the latest local UI changes. The [proposed expansion](m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan) has separate, pending acceptance cases.

Local verification on 29 November 2026 covers signed intake v1, the standalone independent WooCommerce sender and a Shopify Admin API simulator. A Shopify development-store run remains open. The [approved plan](m7-commerce-order-intake.md) defines the eight acceptance groups.

## Operator procedure

1. Open Sales → Commerce intake. An Owner or Admin selects the platform and fulfilment warehouse. The cutover defaults to the time of connection. Choose a specific instant when required. Orders with exact catalog SKUs import automatically, with store-scoped customer links. Existing connections without a default warehouse retain explicit mapping.
2. For an installed Shopify app, configure the API process's private `PQERP_SHOPIFY_INSTALLATIONS` JSON object. Each canonical myshopify.com domain maps to an object with `orgId`, numeric shop ID as string `shopId`, app client secret `secret` and Admin access `token`. Connection creation and resume verify the shop identity through Admin GraphQL 2026-10. Subscribe the installation’s orders/create, orders/updated, orders/cancelled and app/uninstalled webhooks to the connection’s HTTPS callback. Grant order/customer and relevant fulfilment-order/location read access covering every assignment in the pilot shop. Historical reconciliation beyond the usual order-access window needs Shopify approval and sufficient source history. [Shopify orders query](https://shopify.dev/docs/api/admin-graphql/2026-10/queries/orders) · [Webhook delivery and reconciliation](https://shopify.dev/docs/apps/build/webhooks)
3. The PQERP Shopify adapter verifies the raw HMAC and installation and fetches the order from that shop. Custom senders use the [signed public contract](m7-webhook-v1.md). An original creation time at or after cutover is eligible. Earlier commitments, absent or ambiguous times, unsupported totals and incomplete mappings enter review. The time of arrival, payment and replay have no bearing on cutover.
4. Open the received order and inspect the original evidence and processing history. Save a missing mapping. Connections with a default warehouse retry orders held for that reference, and the queue refreshes automatically. For a legacy connection use **Replay order**. Open the linked Sales order and check customer, warehouse, currency and every external line. Sales confirmation reserves available stock. Dispatch, invoicing and cash follow the native workflows.
5. For an earlier order, compare source quantities against existing reservations, dispatch, billing and cash, then **Record disposition** with the references and outstanding commitments. For a changed, fulfilled or cancelled order, record the discrepancy and use the native correction workflow for any existing commitment. A note or stale delivery cannot clear the hold. No automatic replacement draft is created.
6. To recover a missed Shopify order, choose **Scan Shopify orders** and **Continue recovery** until a completed checkpoint appears. Each page commits with its cursor, and subsequent scans overlap the last completed window by one minute. A failed page can be retried. For an independent store, compare its own order list with the connection’s accepted IDs and import any missing original order. Local test-store commands are available in the separately maintained store README.

Manual JSON recovery uses the selected active connection. Switching stores clears an unsent order. Confirm the store before pasting its source order.

## Tested revision and environment

Application, migration, store and acceptance fixtures were tested at local commit `9d95457818abc4b19fc81d0d7e5204d9819beab2`. The verification stack used Node 24.22.2, PostgreSQL 18.6, Prisma 6.19.3, TypeScript 5.9.3, Next 16.4.6, Python 3.13.18 and Playwright 1.65.1 Chromium. The API listened on 4127 and the web workspace on 3027. The worker interruption case deployed all 22 migrations to its own disposable database.

| Final verification | Observed result |
|---|---|
| HTTP API · pytest | 69 passed |
| PostgreSQL · Node integration tests | 13 passed |
| Browser · Playwright | 21 passed |
| TypeScript · API and web projects | Both passed |
| Production web build | Passed |
| Independent adapter unit tests | 2 passed |
| Standalone store | Customer registration and sign-in, cart, two-unit checkout, account order history and merchant order detail passed. Reseeding preserved products and orders. |
| Shopify provider schema | Installation identity, order lookup and recovery selection validated against Admin GraphQL 2026-10. Native transport and order responses were simulated. |
| Shopify development store | Pending. No installed development store, private credentials or reachable Shopify callback were supplied. |

## Acceptance cases

| Case | Expected | Observed |
|---|---|---|
| Cutover across both connections | T−1 ms enters individual reconciliation. T and later eligible orders each produce one draft across retries. | Both connector fixtures used T = 2026-11-29 00:00:00 UTC. The earlier order stayed in Review, the repeated boundary order had one draft and the recovered T+1 ms order had one draft. Explicit operator replay of all three Shopify boundary fixtures preserved their draft IDs and line quantities. Missing and offset-free times entered Review. The independent store also exercised an exact boundary taken from an actual Woo order. |
| Import and confirm | Five ordered mugs at Main with seven on hand have zero reserved until Sales confirms. | Native draft matched customer, warehouse, SKU, each, quantity 5, INR 175 and external line ID. On-hand/reserved/available moved from 7/0/7 to 7/5/2 at confirmation. Operator confirmation was denied. Only native dispatch on the second confirmed order issued its two available mugs. |
| Exceptions and authority | Whole-order hold on mapping, warehouse, multi-location and price exceptions. Operators can correct and replay. Invalid and cross-tenant requests create zero drafts. | Unknown SKU/customer/location, an inactive warehouse and a split order entered Review. The Chromium workflow corrected the SKU mapping and opened the resulting draft. A separate built-in Operator account corrected all three mappings, replayed successfully and received 403 on confirmation. Receipt signatures failed with 401, foreign organisations could neither read another queue nor recover to its connection, and the built-in Operator could replay but could not rotate credentials. |
| Two independent senders | Shopify 42 and custom 42 produce two distinct draft IDs. Replay preserves both. | One organisation received both signed sources. Each 42 linked one five-unit line to its own draft. A custom signature sent to a different organisation’s connection failed. A different Shopify domain and delivery after uninstall were rejected. |
| Interrupted intake | Durable receipt survives worker interruption. An uncommitted draft rolls back and a lost ACK can be retried without duplicating the committed draft. Rotation invalidates the old key. | Three worker children were terminated by SIGKILL before creation, after draft/link creation inside the transaction, and after commit. The HTTP acknowledgement was held on the server and the socket dropped. Redelivery retained the committed ID and single line. Rotating the key rejected the old credential and accepted the new credential against the original identity. |
| Commercial totals | Unsupported charges, discounts, tax, currency and rounding enter review before confirmation. Paid status posts no cash. | Discount plus shipping, nonzero tax, mismatched currency and a one-paise total difference were held without a draft. A paid five-unit source at INR 175 imported at INR 875. Database counts after import, recovery and replay were zero for shipments, Finance documents and cash entries in the interruption/recovery fixture. |
| Recover a missing delivery | Resume after a failed page, discover an order with no receipt and converge with its delayed webhook and concurrent replay. | Simulated Admin API page two failed with 503. Cursor 1 survived. The resumed scan accounted for orders 41–43, cleared its cursor and wrote the completed checkpoint. Order 43 was imported before delivery. Concurrent replay/delivery and two worker transactions retained one draft and one line. The operator also used the recovery controls and opened the linked order in Chromium. |
| Changed or cancelled upstream | A changed, fulfilled or cancelled order stays held through stale delivery. No silent rewrite or new posting. | Recovery found an edit from five units to four, a cancellation and a fulfilled order. All three remained held. A stale open delivery retained the reviewed five-unit draft, confirmation and dispatch were blocked, and no new reservations, shipments, invoices or cash appeared. The operator’s disposition and receipt history were visible. |

[HTTP cases](../tests/test_commerce.py) · [Worker and provider simulation](../tests/fixtures/commerce-cases.ts) · [Operator browser workflow](../tests/commerce.spec.ts) · [Redacted screenshots](../screenshots/README.md#m7-commerce-intake)

## Independent WooCommerce store against PQERP

WordPress 6.9.4 and WooCommerce 10.5.3 ran on MariaDB 11.4.5 in Docker. The store used cash on delivery in INR. The actual WooCommerce native order-created subscription delivered to the separate Python adapter. Its outgoing requests used verified HTTPS and PQERP contract v1. These results use the real local WooCommerce application and public ERP endpoints.

| Case | Expected | Observed |
|---|---|---|
| Normal checkout | Customer and merchant see two mugs at ₹350. Native delivery creates one unreserved, unshipped draft. | Store order 24 produced draft `cmx1qcn2v001jddwasaejcx1h` with one two-unit line at ₹175, reserved 0 and shipped 0. |
| Duplicate | Original draft ID, line and quantities survive repeat delivery. | Repeated native deliveries of order 19 returned receipt `b4cfa18d-4b87-4b5f-b7c5-15cfb38ffb2a`. Draft `cmx1pvz74002cdd15rmaocqq3` retained its two units. |
| PQERP stopped | Checkout succeeds while downstream is offline, then queued delivery imports on restart. | Order 25 completed in WooCommerce while the test API process was stopped. The adapter recorded HTTP 502 and retried. After restart it received acceptance on attempt 5. Draft `cmx1qeywk0001dd30n1mq3yyx` contained two units. |
| No webhook at all | Source list reveals the missing ID. Recovery and later native delivery converge. | Paused the native subscription before checkout. Woo listed order 26 while the ERP queue contained no 26. Exported its source record, recovered it through the authenticated public endpoint, reactivated the hook and delivered it late. Both checks returned draft `cmx1qf87i0006dd30dkg3d28v`. The standalone Python signed example also replayed it over HTTPS and retained that ID. |
| Exact cutover | Earlier order delivered late stays in review. Boundary order imports once. | Store cutover was 2026-11-29 10:47:17 UTC. Order 17, created at 10:46:49, remained in individual reconciliation. Order 19, created exactly at 10:47:17, retained one draft after repeated delivery. |
| Invalid signature | Receiver rejects the delivery before it creates an intake row or draft. | The Woo receiver returned 401 for a bad native signature. Test ID 999999 was absent from the ERP queue. The generic PQERP receiver independently rejected invalid and wrong-connection signatures. |

## Debugging and release work

The standalone installation initially inferred a filesystem path in its site URL. Explicit home/site URLs and a post-activation permalink refresh restored the account and product routes. The browser check now waits for WooCommerce's password-strength evaluation and checks the merchant quantity on the item row. During operator review, switching orders retained the prior order’s unsaved disposition text. Keying the detail form by order fixed it and the browser test asserts the new field is empty.

A concurrent regression run let the ordinary API worker consume a simulator delivery with no matching local installation credentials. Missing server credentials now produce a retryable processing failure. The crash harness also owns a separately migrated database, so its process kills and withheld responses run deterministically. The supplementary Shopify browser run also used a private database and a single configured worker after a competing unconfigured worker delayed replay in a shared fixture. Configure every worker serving a given installation with the same private registry. Verified the final migration from scratch. The earlier copy applied to the shared verification database differed only by a trailing newline, and its verification-only checksum was aligned after checking the old bytes.

For M8, take the implementation revision above, v1 contract, migration `202611290005_commerce`, [restricted runtime grants](../README.md#commerce-runtime-grants) and this replay procedure. Complete the Shopify development-store run before accepting that provider. The merchant, Finance and operations team still own the live cutover, opening-order reconciliation, restricted deployment, throughput and restore targets, sign-offs and release decision. M8 pilot execution has not started. [M8 rehearsal plan](m8-pilot-and-release.md)

## Sales workspace repair · 29 November 2026

Tested local implementation `d0cd43a85e0eb09fa8e8baed0d4c35aee0873110` with PostgreSQL and Chromium. The reported workspace still ran an M6 schema. Customers loaded, but Sales order reads joined the missing CommerceOrder table. Two other local databases also needed migrations.

| Case | Expected | Observed |
|---|---|---|
| Existing affected organisation after migration | Existing documents are readable | All three Sales orders and their details, two customers, three purchases, eight receipts and three issues loaded. Transfers returned an empty list. Eleven report queries completed. |
| API launched against an incomplete schema | Report unavailability before serving business requests or consuming orders | The isolated PostgreSQL regression removed the expected commerce table by renaming it. Auth, Sales, intake, Purchasing, Finance, Inventory and webhook requests returned 503. Restoring the table restored ordinary session responses and access checks without restarting the API. |
| One Sales list request fails | Identify the failed list and allow an in-place retry while Customers remains available | Chromium showed the buyer alongside the order error, retried the list and displayed the existing draft. [Sales retry panel](../screenshots/77-sales-retry.png) |

All 69 API, 14 PostgreSQL and 22 browser tests passed. Both TypeScript checks and the production build passed. The browser case also passed separately while capturing the screenshot. Shopify development-store acceptance and M8 release work remain open.

## Direct WooCommerce setup · 29 November 2026

Implementation `e64956e` adds the native WooCommerce sender and advertises a complete per-connection receiving URL. Existing Custom and Shopify connections keep their respective signatures. The direct flow uses the same warehouse, customer and SKU mappings, cutover, durable intake, recovery and Sales draft processing. [Browser walkthrough](../screenshots/README.md#connecting-woocommerce-directly)

| Check | Expected | Observed |
|---|---|---|
| Admin setup | Choose WooCommerce and obtain a delivery URL and one-time credential | Chromium created a disposable connection, read the absolute URL and hid the credential. The local WooCommerce Add webhook form opened with WP REST API Integration v3 selected. |
| WordPress transport | WooCommerce can reach the advertised HTTPS URL and sign the native JSON | Using the installed WordPress HTTP client and WooCommerce signature generator, an activation ping returned 200 and a fictional signed order returned 202. Its isolated Sales draft held two units at zero reserved and zero shipped. |
| Authentication and cutover | Reject invalid signatures and topics without creating intake. Earlier orders go to review. | Invalid signature returned 401, wrong topic returned 422 and the queue was empty. An order created one second before cutover entered individual reconciliation. |
| Source recovery and duplicates | Recover an eligible source order and later deliver its native webhook without duplicating the draft | The source order created exactly at cutover, two mugs at ₹175 each, retained one receipt and one draft across recovery and repeated delivery. |

Verification used local PostgreSQL, Chromium and the installed WooCommerce store. No new subscription was saved in Fieldstone. The merchant’s manual save and checkout on the new direct connection remain available for their test. Shopify development-store verification remains open.

## First checkout from scratch · 29 November 2026

Tested revision `5c53440` with additive migration `202611290006_store_defaults`. The disposable WooCommerce 10.5.3 store and its database started empty on a separate local port. A new PQERP organisation had one warehouse and a MUG catalog item. The connection was created in Chromium using the default cutover and the shop subscription was saved in the WooCommerce admin.

| Case | Expected | Observed |
|---|---|---|
| First checkout by a new registered customer | One Sales draft with the matching SKU and store warehouse | The customer registered, signed in, bought two mugs for ₹350 COD, and saw order 18 in their account. The merchant saw the same order. The PQERP worker created the customer and draft for two mugs at Main, zero reserved and zero shipped. No manual mapping or replay. |
| Duplicate and guest deliveries | Preserve one draft per connection and source order | Repeated registered-buyer delivery returned the original receipt. Recovery of a guest order followed by its delayed delivery retained one draft with a separate store guest customer. |
| Unknown product reference | Hold the order until the operator identifies the product | Saving the matching SKU override requeued the affected order and produced its draft automatically with the registered buyer's original customer ID. |
| Invalid sender and early orders | Preserve integrity of intake and cutover | Bad signature was rejected; a source order one second before cutover entered individual review. |

Final local regressions passed: 70 API, 14 PostgreSQL, 23 Chromium and two adapter tests, both TypeScript checks and the production build. The Shopify development-store test remains open. M8 pilot execution remains separate. The approved Fieldstone reset was verified after checkout on the separate store; Fieldstone's existing shop orders and Sales drafts were retained.

## Sales and intake UI regression · 30 November 2026

Verified the working tree based on `787b46a` with the local copy feedback, allocation feedback, order heading and audit history changes. A fresh API and production web build served the verification database at localhost:3193. All 70 HTTP API, 14 PostgreSQL, 23 Chromium and two independent adapter tests passed. Both TypeScript projects and the production build passed. The first test server used an older API that rejected WooCommerce connections. The complete API and browser suites were rerun on the current stack.

The Fieldstone manual test shows order 40 closed after cancellations of four and one on the same five-unit line, with zero shipped and billed. Earlier real WooCommerce checkout evidence and Shopify simulator coverage are recorded above. This regression did not repeat a real store checkout. Live Shopify development-store acceptance and the M8 merchant pilot remain open.
