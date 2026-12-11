# M8 acceptance · isolated Fieldstone rehearsal

**30 November 2026 · Fieldstone WooCommerce rehearsal complete. All agreed rehearsal targets passed. Production release on hold.** The owner selected Fieldstone WooCommerce as the test merchant and Main as its single fulfilment warehouse. The live merchant will be selected separately. This record applies the [M8 release plan](m8-pilot-and-release.md) to the revision merged through PR #1, `c02593792a1af58c76d6a3c353f4bc80561bfb2f`. The [M7 handoff](m7-acceptance.md#milestone-close) records the earlier, actual local WooCommerce checkout.

## Scope and authority

The original plan named Shopify first. WooCommerce offers the shortest path to verifying the merchant’s stock, reservation, billing, payment and recovery controls because M7 already exercised an actual Fieldstone checkout, missed delivery, retry and read-only order and stock comparisons. This run used WooCommerce-shaped synthetic source orders and signed native webhooks. A live WooCommerce pilot must still verify the merchant’s installation, source coverage, mappings, staff and infrastructure. A Shopify-first merchant needs a separate installed development-store test covering installation identity and read scopes, callback delivery, location assignments and missed-order pagination. Each additional custom storefront needs end-to-end verification of its sender, source list and retry procedure.

| Decision | Fieldstone rehearsal |
|---|---|
| Cutover by original creation time | 30 November 2026 **11:06:05 +05:30 Asia/Kolkata**, **05:36:05 UTC**. Exact boundary included. Earlier orders require an individual disposition. |
| Opening records and authority | Operations lead reviews stock, reservations and earlier commitments. Finance reviewer checks valuation, test ledger, invoices and payments. Rehearsal lead may pause, roll back and resume this isolated service. Reviews below used synthetic role accounts. |
| Finance settings | INR, verification ledger, separate M8-TEST series, test invoice numbers, no sole-owner bypass. INR 1 transfer review threshold exercised independent review. Test threshold chosen to cover the fixture. Registration transport simulated in the separate Finance regression. |
| Workload | 5 eligible orders per minute for 15 minutes, followed by 20 in one minute. At least 95% should have a Sales draft within 60 seconds of webhook receipt. |
| Recovery | Restore service within 30 minutes using a recovery point at most 5 minutes old. Replay the overlap and account for every source order with zero missing or duplicates. Route test alerts to Operations. |
| Live authority | Owner retains production go-live, pause, rollback and resumption authority. Obtain separate explicit approval before using live merchant data, making production changes, or going live. |

## Environment and regression

Local macOS, Node 24.22.2, PostgreSQL 18.6, Python 3.13.18, Prisma 6.19.3, Next 16.4.6 and Playwright Chromium. A fresh password-protected cluster listened on loopback port 55938. The production web build ran on 3198, the restricted API on 4198, and a second API for the connector drill on 4199. The database owner ran migrations, dumps and the database regression fixtures. The application used a separate non-owner login with the [documented grants](../README.md#audit-privileges-for-deployment). No merchant export or existing Fieldstone installation was used. Store-side fixtures supplied original orders and accepted read operations only. No statutory submission or production deployment occurred.

| Check actually run | Expected | Observed |
|---|---|---|
| Full regression on the merged revision | Existing journeys and build pass | 70 pytest HTTP cases, 15 PostgreSQL cases, 24 Chromium cases and 2 independent adapter unit tests passed. API and web TypeScript checks and production web build passed. |
| Initial migration and populated upgrade | Restricted API can work after deployment. Existing records survive the last additive migration. | Applied all 25 migrations to a fresh database. On a separate populated synthetic backup, reconstructed the preceding schema by removing the final nullable column (all values verified null) and its migration marker. Redeployed `202611300002_woo_read_access` over the previous 24. Ordered JSON row hashes matched for all 44 application tables after upgrade. |
| Registration, tenant and audit protections | Simulated uncertain registration can reconcile without duplicate issuance. Cross-organisation and unauthorised accesses fail. | Finance integration reconciled a lost simulated IRP reply to the original invoice. HTTP regression exercised foreign-tenant denial. Database regression verified a restricted role could append audit events and could not rewrite or clear them. |

## Opening ledger and cutover

The synthetic count sheet starts with 20 MUG at INR 100 each in Main and INR 300 cash. The test ledger stages the earlier native order with preceding-day effective dates before submitting its source order for cutover review. One unit sells for INR 175. Operations checked on-hand, reserved and available quantities. Finance checked both cost methods and cash by account.

| Checkpoint | Expected | Observed |
|---|---|---|
| Brought-forward order 999 | Of five ordered, two shipped and billed for INR 350, INR 100 paid to Bank, INR 250 due. Main owes three reserved units. | On-hand / reserved / available **18 / 3 / 15**. Both valuations **INR 1,800**. Cash **300**, Bank **100**. T−1 second entered Review with no new draft. Operations recorded the native order reference, invoice TEST-M8-TEST-000001 and remaining commitment. Replay preserved the original order, shipment and invoice. |
| Exact-cutover order 1000 | One draft and one MUG through confirmation, invoice, dispatch and receipt. | Signed redelivery retained the same draft. Operations could inspect the order and received 403 on confirmation. Authorised confirmation, test invoice TEST-M8-TEST-000002, dispatch and INR 175 bank receipt completed. Outstanding **0**. On-hand / reserved / available **17 / 3 / 14**. Both valuations **1,700**. Cash **300**, Bank **275**. |
| Independent approval and matching | Transfer INR 25 from Cash to Bank under staffed controls. | Posting before approval returned 409. Author self-review returned 403. A distinct Admin approved, the lead posted and the Finance reviewer matched the test statement and cash slip. Cash **275**, Bank **300**. Operations was denied Finance documents and Finance was denied the Sales intake queue. |
| Order and payment report | The commerce report traces INR 175 shipped, invoiced and collected to order 1000 and its invoice. | Checked report source IDs against the issued document and opened the INR 175 test invoice from the Finance report in Chromium. The earlier native invoice remains individually accounted for in the ledger. [Order, issue and invoice walkthrough](../screenshots/README.md#m8-fieldstone-rehearsal--30-november-2026) |

The fixture initially supplied an invalid opening request UUID and an overlength disposition. The API rejected both with 422. Continuing from the last accepted record produced one opening movement and one disposition.

## Connector failure and operator handover

A separate populated copy retained the cutover evidence. Its read-only WooCommerce transport supplied synthetic orders and products. Page two of the orders scan returned HTTP 503. The Operations lead account saw the failing phase and page through the comparison API at 05:40:23 UTC and in Chromium. The test alert destination was the open Operations comparison panel. External paging and on-call acknowledgement remain live deployment decisions.

After transport recovery, the lead retried the same scan. It completed and identified exactly one missing delivery, **2000**. Recovery using the original source JSON followed by a late signed webhook retained one receipt and one Sales draft. The comparison then had zero findings. [Alert, earlier-order review and recovered receipt](../screenshots/README.md#m8-fieldstone-rehearsal--30-november-2026)

## Timed load and recovery

| Phase | Target | Eligible / within 60 seconds | Measured p95 | Slowest |
|---|---|---:|---:|---:|
| Sustained | 5 orders/minute for 15 minutes | 75 / 75 | 0.979 s | 1.020 s |
| Burst | 20 orders within the next minute | 20 / 20 | 0.705 s | 0.728 s |
| Combined | At least 95% within 60 seconds | 95 / 95 | 0.977 s | 1.020 s |

Every scheduled signed webhook received HTTP 202. In minute windows aligned to the cutover, receipt counts were five in each of the first 15 minutes and 20 in the sixteenth. Latency uses first durable Webhook and first Imported timestamps in the same receipt history, with nearest-rank p95. Order 1000’s redelivery counts once. After load, the report showed 95 orders and INR 16,625 ordered. One order was shipped, billed and collected for INR 175.

The backup was taken during sustained traffic after order 1064. A PostgreSQL exported snapshot supplied both the custom-format dump and the independent ordered row hashes for every public table. Recovery point **05:48:55.012 UTC**, dump SHA-256 `5cfa24c23385ac4aaadb9085513296ea89cc412d336b303f83e2dfc52da14522`. The lead stopped the original rehearsal API at **05:52:05.992 UTC**. Backup age **190.98 s** met the 300 s target. Source order 3001 had committed after the snapshot. Order 3002 attempted delivery during the outage and failed.

The lead restored into an empty database in the isolated cluster and restarted the same application revision with the restricted login. Schema migrations and all **45 table hashes** matched the recovery point, including approval decisions, matching evidence, audit history, source IDs and allocations. Authenticated report, stock, cash and denied-access checks completed **2.92 s** after the stop. The database at that point contained 65 eligible source orders. The overlap included the last backed-up order, 30 subsequent load orders, 3001, and the missed order 3002.

**Recovery result.** At **36.324 s** from service failure, all overlap orders had reconciled, within the 30-minute target. Order 1064 retained its draft ID on replay. All 65 backed-up eligible orders retained their IDs. The 31 original drafts committed after the backup (1065–1094 and 3001) received new internal IDs on replay. Order 3002 was recovered for the first time. Every external order was accounted for exactly once. Replayed events have new timestamps and internal references. Preserve the source manifest and incident evidence whenever other systems reference a regenerated draft.

**Pause and resume.** After recording order 3003’s accepted receipt, the lead paused intake while that receipt was Pending. Order 3004 was refused with HTTP 403, and manual recovery while paused returned 409. Before resumption the lead checked the two issued invoices, partial order, movements, valuation and cash against the closing sheet. After resumption 3003 completed under its original receipt. Source-list recovery and late delivery of 3004 converged. The final ledger contained exactly **100 source IDs** (99 eligible, one earlier in Review), 99 linked Sales orders and the one original native order. The separate connector-copy case 2000 is excluded from those counts.

**Closing reconciliation.** The report showed INR 17,325 ordered, INR 175 shipped, invoiced and collected for imported orders. The earlier native invoice retained its INR 250 outstanding. Main held 17 on hand, 3 reserved, 14 available, inventory value INR 1,700 under both methods, Cash INR 275 and Bank INR 300. Final comparisons to the source database found identical invoices, allocations, shipments and lines, movements, stock entries, cash entries, reviews, matches, roles and memberships. Fieldstone’s audit count moved from 147 in the stopped source to 152 after recovery. The count difference comprised the three newly imported orders and the pause and resume events. The runtime login on both databases had SELECT and INSERT on Audit, lacked UPDATE, DELETE and TRUNCATE, and had no superuser, database-creation or role-creation privileges.

**Recovery limits.** This was an application outage and logical database restore on the same host and cluster, with the test secrets and role already available. The recovery window contained unposted drafts. A live incident with a post-backup shipment, issued invoice or payment needs independent reconciliation of that posting before resumption. The timed result is for the small synthetic dataset. Test paging, larger restores, independent backup storage and loss of the deployment host still require deployment evidence. Temporary M8 services were stopped after verification.

## Repeating the drill with an approved pilot

1. Operations freezes the opening sheet by SKU and warehouse, including holds and reservations. Finance records the cost method, unit costs, cash and bank balances, allocated receipts and open invoice numbers. For every earlier source order, record original creation time, source and native references, quantities already shipped and billed, amount collected, remaining commitment, fulfilment owner and disposition. Choose a quiet cutover after the warehouse count and Finance reconciliation. Record the offset and UTC instant.
2. Preserve a read-only source manifest independent of PQERP, with original order IDs, creation times and line values. Generate a source order exactly at cutover, redeliver it, and recover one omitted order before its late webhook. Keep the original source payload for replay. In the synthetic load run IDs 1000–1074 were sent every 12 seconds and 1075–1094 every 3 seconds in the following minute. Measure each ID from its first durable Webhook event to its first Imported event. Include all eligible IDs in the denominator and investigate missing completions.
3. During a connector fault, Operations records the failing connection, phase, page and last successful scan. Inspect the comparison panel, retry the failed page and compare source IDs to received orders. Use the original source record for recovery. Finance verifies the source-linked invoice and allocation for every posted order before approving the closing totals.
4. At a service fault, the rehearsal lead records the outage and freezes writes. Preserve evidence of subsequent accepted orders, payments, issued numbers and stock postings. Restore a separate database at a known recovery point, verify restricted grants and audit history, then replay the overlap by store and external order ID. Reconcile issued invoices and native postings individually. An unresolved difference holds resumption. For a pause, record the last accepted event before pausing, list orders created while paused from the source, then resume, recover and recheck duplicates and balances.
5. Operations and Finance hand their signed reconciliation to the decision owner. Record the action, timestamp, exceptions, next checkpoint and who supports the store. Retain backups, manifests, credentials and identifiable records in restricted storage.

## Outstanding live decisions and release work

| Owner | Before release |
|---|---|
| Pilot owner and merchant | Select the live merchant and platform, warehouse/location mappings and production cutover. Name the opening-data owners, Operations lead, Finance signer, support contact and cover. The user retains production decision authority. |
| Operations | Confirm busiest sustained and burst intervals, acceptable draft latency, downtime and data loss. Confirm duty acknowledgement and escalation, signed stock and outstanding commitments. Verify source-list access covers the whole replay window with a read-only key. |
| Finance | Confirm accounting system, currency, valuation method, opening amounts by account, reviewer assignments and approval mode, last legacy and first native invoice numbers, registration applicability and any required provider acceptance. Sign the opening and closing differences. |
| Deployment lead and owner | Verify migration-owner/runtime separation in the deployment, secret recovery on a fresh host, backup retention and recovery cadence, monitoring and shift handover. Repeat target measurements at representative data size and infrastructure. Obtain explicit permission for live data and production work, then record the owner’s separate go-live or hold decision. |

An unexplained stock, invoice or cash difference, an unaccounted source order, or an unmet recovery target keeps the affected workflow on hold.

## Vercel staging preview · 11 December 2026

Source revision `905da64` packages the merged CI revision `95b870c` for review in the separate pqerp-staging project. Its free Neon database received all 27 migrations and the documented runtime grants. Preview uses the restricted application login. The container waits for API database readiness before opening its public port.

Verified the root page, anonymous session, synthetic email signup, authenticated session, organization creation and organization readback against the hosted preview. CI also passed on the merged main revision. Idle-container worker continuity, live integrations, merchant data and production cutover remain outside this staging check. The existing production release hold still applies. [Review deployment](https://vercel.com/jojo-5be4/pqerp-staging/E9ug2Z6TLPzmM1E9kR3rmkdnQupB) · [Main CI run](https://github.com/Spydero/PQERP/actions/runs/48729281707)
