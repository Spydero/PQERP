# M7 acceptance and M8 handoff

The [WooCommerce comparison acceptance](#woocommerce-comparison-and-analytics--30-november-2026) covers the current local implementation. The [earlier UI regression](#sales-and-intake-ui-regression--30-november-2026) records the original inbound workflow.

**Subsequent M8 result.** The Fieldstone WooCommerce rehearsal passed. Production release is on hold. Shopify development-store testing is deferred until the owner has access. [M8 acceptance](m8-acceptance.md)

Local verification on 29 November 2026 covers signed intake v1, the standalone independent WooCommerce sender and a Shopify Admin API simulator. A Shopify development-store run remains open. The [approved plan](m7-commerce-order-intake.md) defines the eight acceptance groups.

## Milestone close

**30 November 2026. M7 implementation is complete for the agreed local scope.** The final Fieldstone walkthrough used the local WooCommerce installation and the PQERP verification working tree based on `08dda82`, with PostgreSQL database `pqerp_verify`. The dated entries below identify the revisions and checks for each delivery.

| Platform | Implementation and verification |
|---|---|
| WooCommerce | Tested against an actual local WooCommerce store. Coverage includes native signed order creation, checkout into Sales, duplicate delivery, missed-order recovery, and Fieldstone order and stock comparisons using a merchant-supplied Read key. |
| Shopify | Implemented native signed intake, shop identity checks, order lookup and recovery. Automated tests exercised a simulated Shopify Admin API. End-to-end testing with an installed Shopify development store is deferred. |
| Other platforms using custom webhooks | Implemented the signed v1 sender contract. Fixtures and the independent WooCommerce sender exercised it. End-to-end delivery from any additional storefront or platform remains untested. |

**Delivered scope.** Eligible orders create a native Sales draft with source references, customer, SKU and warehouse mappings. Cutover checks, review, retries, replay and recovery handle exceptions and duplicate deliveries. Sales confirmation, reservation, dispatch, invoicing and cash posting follow the existing PQERP workflows. For WooCommerce, admins configure encrypted read credentials through the UI. Manual and scheduled scans retain findings and history for review. Operations reports demand, availability and comparable stock differences. Finance reports sales and payment evidence by currency. Store write-back and automatic corrections to PQERP drafts are outside the agreed scope.

**Fieldstone manual results.** Orders 38–41 appeared as imported. Confirming order 39 showed five MUG units awaiting stock. Cancelling all five NOTE units on order 40 left zero outstanding and the scan flagged WooCommerce 5 versus PQERP 0. Finance showed INR 2,525 ordered, INR 450 cancelled and INR 0 collected. The stock report listed six products and showed MUG at 1 in WooCommerce versus 0 sellable in Main, a difference of +1.

**Verification and release.** The comparison regression recorded 70 HTTP API, 15 PostgreSQL, 24 Chromium and two adapter tests passing, plus type checks and a production build. Later UI changes had targeted checks documented below. Production deployment, migration and grant verification, and pilot sign-off remain future release work. At M7 close, M8 had not started. [Subsequent M8 rehearsal](m8-acceptance.md).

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

For M8, take the implementation revision above, v1 contract, migration `202611290005_commerce`, [restricted runtime grants](../README.md#commerce-runtime-grants) and this replay procedure. Complete the Shopify development-store run before accepting that provider. The merchant, Finance and operations team still own the live cutover, opening-order reconciliation, restricted deployment, throughput and restore targets, sign-offs and release decision. This handoff preceded the [M8 rehearsal](m8-acceptance.md). [M8 rehearsal plan](m8-pilot-and-release.md)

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

## WooCommerce comparison and analytics · 30 November 2026

Tested the working tree based on `08dda82`, migration `202611300001_commerce_comparison`, using Node 24, PostgreSQL in `pqerp_verify`, the isolated API on 4195, and the production web build on 3195. The provider fixture checks the HTTP method, origin, pagination and redirect policy. Orders and payment evidence in these cases are synthetic.

| Case | Observed result |
|---|---|
| Manual request, scheduled worker and interrupted pagination | Concurrent requests shared a scan. A 503 on order page two retained the checkpoint. The retry resumed that page and read the product and variation collections before publishing. |
| Missing and late order | The scan recorded a missing delivery and created zero Sales orders. Delivery through intake created one draft and cleared the current finding. Scan history preserved the original missing result. |
| Changed order and stale source response | The comparison showed three in the store against five in ERP. All five units remained reserved. A later scan returning an older source modification retained the newer comparison. |
| Demand and payment | Five draft units moved to confirmed demand on confirmation. Cancelling two left three confirmed units. A 500 INR order showed zero collected until a posted receipt allocation existed. A draft receipt contributed zero. Browser coverage separately showed an upstream paid order with zero ERP collections. |
| Stock comparison and scope | A managed variation with eight in the store and seven sellable in Main showed +1. Removing the warehouse coverage assertion suppressed the difference. Tenant mismatch denied the lookup. Inventory-only access denied all three commerce report endpoints, including summaries and exports. |

Release work includes provisioning a dedicated read key and running a scan against an authorised WooCommerce installation, applying the migration and grants in the target workspace, and agreeing retention and scan frequency for that store's volume. Live Shopify and the M8 pilot remain separate. [Operator setup](m7-commerce-order-intake.md#using-woocommerce-comparisons)

All 70 HTTP API tests, 15 PostgreSQL integration tests, 24 Chromium tests and two standalone adapter tests passed. Both TypeScript projects, the production web build and whitespace checks passed. [Browser evidence](../screenshots/80-commerce-payments.png)

### Store credentials in Connection settings · 30 November 2026

Tested the working tree based on `08dda82` with migration `202611300002_woo_read_access` on `pqerp_verify`. The PostgreSQL comparison test passed with synthetic provider responses, covering credential verification, encryption scoped to the connection and subsequent scans. Three commerce Chromium cases passed on ports 3195/4195, including entering dummy credentials and rejecting a loopback target. Both TypeScript checks and the web production build passed. A successful scan using the merchant's actual HTTPS store and Read key is still pending.

The Fieldstone preview at localhost:3027, working tree based on `08dda82`, reached the WooCommerce orders and products endpoints over the local HTTPS bridge. Dummy credentials received HTTP 401. The other loopback port and production-mode checks returned 422. TypeScript and the Chromium connection setup test passed. The merchant still needs to test their own Read key.

### Fieldstone live read scan · 30 November 2026

On the verification workspace based on `08dda82`, Fieldstone saved its merchant-supplied Read key through the UI. The second local API sharing the scan queue initially rejected the loopback address. Both verification APIs now use the same fixture certificate. The scan finished with four order observations and six stock observations. The historical comparison reports order 40, line 27, NOTE, with five units in WooCommerce and zero in ERP after the ERP cancellations. The initial failed attempt remains in scan history.

### Connected-store settings · 30 November 2026

Working tree based on `08dda82`, local verification database and preview on port 3027. Three commerce Chromium cases passed. The settings case exercises first setup and validation, then uses a configured response fixture to check replacement and cancellation on a 390px viewport. Both TypeScript projects and the production web build passed. Merchant key rotation was not performed.

The intake list revision on the working tree based on `08dda82` passed both TypeScript checks and all three commerce Chromium tests on localhost:3027. The recovery test checked the collapsed mapping editor, saved a SKU override, selected the received order and opened its linked Sales draft.

### Fieldstone manual stock comparison · 30 November 2026

The merchant tested the local Fieldstone WooCommerce store against the PQERP verification workspace based on `08dda82`. After saving a tracked quantity of one for MUG and scanning, the Main warehouse report showed store quantity 1, ERP sellable 0, difference +1 and status **Comparable**. The other five products showed **Store quantity unknown** and a dash for the difference. This completes the Fieldstone numerical stock check. At this M7 checkpoint, Shopify and M8 were still pending. The [subsequent Fieldstone rehearsal](m8-acceptance.md) passed. Shopify development-store testing and live pilot selection remain open.
