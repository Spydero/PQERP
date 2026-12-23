# Development change notes

Record dated fixes, pilot observations and their verification here. The [roadmap](plan.md) holds milestone decisions and the initial acceptance runs. Earlier onboarding entries are in the [onboarding change log](onboarding-change-log.md). The [database workflow map](database-workflows.md) follows records between modules.

**Current M8 result.** The isolated Fieldstone rehearsal passed. The live merchant and production release decision are pending. Earlier entries record decisions and status as of their dates. [Fieldstone acceptance](m8-acceptance.md)

## M5 pilot follow-up · 29 November 2026

- The pilot Inventory and Valuation pages displayed “Request failed” while the pilot database lacked the M5 movement-order column and valuation-close table. Applying the M5 migrations restored the reads. A read-only check on the Main warehouse returned nine blue mugs, two movements and one stock control entry.
- Commit `71e7c42` updated the valuation layout, local evidence timestamp display and expandable report sections. Inventory now identifies failed balance or entry-history requests and offers a retry. The browser checks exercised retry recovery, desktop and mobile layouts, and keyboard expansion. API and web TypeScript checks passed before push. The [initial verification counts](plan.md#m5-implementation-and-verification--29-november-2026) predate this UI follow-up.
- The signed pilot report through 29 November 2026 showed ₹2,500 inventory, ₹300 COGS, ₹525 net sales and ₹225 gross profit under each method. In the separate November 2020 close example, the pilot walkthrough displayed the expected December adjustments of ₹24 to inventory and ₹16 to COGS.
- The role editor lists separate Finance permissions to view valuation and to close it. Both require Finance view access. The existing custom-reader regression covers report access, denial of close and revoked export access.

## M5 acceptance review · 29 November 2026

A mixed-price return exposed a FIFO ordering error. A customer returned a ₹100 unit into inspection. While it was held, purchasing received a ₹120 unit. Releasing the return appended its layer behind the newer receipt, so the next sale incorrectly charged ₹120. Release now preserves the layer's order when it becomes available again. The regression posts each step through the API. It failed on the previous code and passed after the fix, with FIFO at ₹100 COGS and ₹120 ending stock and moving average at ₹110 each. No migration is required. Previously signed snapshots retain their figures.

| Approved case | Evidence checked |
|---|---|
| 1 and 6 · Two prices and late freight | Both methods matched the planned figures. The supplier portion trace split ₹20 as expected and company totals survived the transfer and reversal. |
| 2 and 5 · Partial bills, credit and close | The open and signed scenarios reconciled. November stayed at ₹600 stock and ₹400 COGS after close. The next open period showed +₹24 and +₹16. Settlement and a repeat report added no cost. |
| 3 · Returns, reversals and write-offs | The ₹125 hold disposal reconciled. The additional mixed-price release regression covers the subsequent sale. |
| 4 · Replay, evidence and access | Document and delivery retries, concurrent close, legacy missing cost, backdating, paise and denied report/export access have coverage. An actual file-import replay awaits the M7 import service. |

The isolated branch copy contained the committed application plus this fix and regression. All 63 API tests, 11 PostgreSQL integration tests and 18 Chromium workflows passed. The earlier count of 19 included a local M4 browser test. API and web type checks and the production build passed. An initial API run used a different origin from the configured sign-in origin and received 403 responses. The successful rerun used the configured web origin. The workflow map's read-only SQL example resolved a bill portion for six units at ₹100 with a ₹30 adjustment back to the receipt movement.

Finance retains official policy approval. Production migration, volume and restore checks remain release work. See the [approved plan](m5-inventory-valuation.md) and [database workflow map](database-workflows.md).

## Staff roles and Finance presentation · 29 November 2026

Owners can assign an existing custom role while creating a staff account. The assignment appears in access history. Local verification and sandbox invoices display “Test copy” on screen and in the PDF. The Finance evidence disclosure and sidebar layout were updated. The browser specifications cover staff creation with a named role, keyboard operation of the evidence form and the invoice label. API and web type checks passed before this commit. See the [M4 Finance plan](m4-finance.md).

## M5 main-branch handoff · 29 November 2026

The fast-forward from the approved plan at `f85eca4` includes the core report and close (`4b04606`), report UI and inventory error handling (`71e7c42`), FIFO return-release correction and workflow map (`5a6f8f5`), and staff-role and Finance updates (`9772e61`).

Verification used the exact application tree at `9772e61` with an isolated PostgreSQL database. All 63 API tests, 11 PostgreSQL integration tests and 19 Chromium workflows passed, including staff creation with a custom role and the signed valuation walkthrough. Both TypeScript checks and the Next.js production build passed. The handoff commit adds this entry to the tested tree.

For production cutover, apply the three M5 migrations and [runtime grants](../README.md#finance-runtime-grants) before the updated application serves traffic. Production deployment, volume and restore checks and Finance policy adoption remain separate release steps. [Milestone verification log](plan.md#m5-implementation-and-verification--29-november-2026)

## M6 reporting plan · 29 November 2026

Recorded the pilot decision to include low-stock warnings alongside confirmed order shortages. The [M6 plan and decision log](m6-dashboards-and-analysis.md) specifies reports, filter scope and acceptance checks. The initial draft left first-shipment performance open.

The follow-up decision includes Orders shipped complete on first dispatch alongside current fulfilment progress. The measure counts each eligible order once and keeps an intentional split visible. Updated the central scope, roadmap acceptance criteria and metric definitions. Checked the [M6 milestone handoffs](m6-dashboards-and-analysis.md#milestone-alignment) against stock posting, M3 order handling, M4 cash, M5 valuation, M7 integration retries and M8 pilot verification. This entry records planning. Implementation and acceptance runs are pending.

The [M6 verification and handoff instructions](m6-dashboards-and-analysis.md#implementation-verification-and-handoff) now specify independent expected figures, database-to-browser debugging, the final regression suites and the evidence required for completion.

## M6 reports and analysis · 29 November 2026

Added the Reports workspace for Operations and Finance. Warehouse minima are audited reporting settings. The existing shipment transaction now records each sales line's pre-dispatch demand on the first posted shipment. The dashboard uses that observation for split-shipment history and M3 corrected quantities for current fulfilment. Cash, balances and cost reports use the M4 and M5 ledgers, dates, grants and signed periods. The [database workflow map](database-workflows.md#dashboard-reads-and-reporting-settings) records the joins and retry rules.

On the dedicated M6 branch, all five [acceptance groups](m6-dashboards-and-analysis.md#implementation-and-acceptance--29-november-2026) passed against isolated PostgreSQL. Final runs passed 68 API tests, 12 database tests, 20 Chromium workflows, both TypeScript checks and the production build. Manual empty-organisation review and responsive screenshot inspection are recorded with the walkthrough. Production deployment requires the migration and restricted-login grant. M8 owns volume and restore verification.

## Reports sidebar and local demo repair · 29 November 2026

Added icons to Reports, Billing, Cash & Bank, Cash Flow and Valuation & margin so their labels follow the same sidebar column as Inventory and the other workspace destinations. The Chromium Reports workflow measured the left edge of every visible desktop navigation label and passed its existing narrow-screen, source navigation and export checks. API and web TypeScript checks passed.

The local M5 demo API logged a missing `StockMinimum` table when loading Stock position and Below minimum. Its database had one pending migration, `202611290004_reports`. Applied it to that demo and reran both report reads. Two purchase prices and November close each returned one stock row and zero below-minimum pairs. Verification covered the local demo and isolated browser fixture. [M6 acceptance record](m6-dashboards-and-analysis.md#implementation-and-acceptance--29-november-2026)

## Reports layout · 29 November 2026

The [M6 Reports workspace](m6-dashboards-and-analysis.md) now displays clickable overview cards with prominent figures and units, highlights the selected card, and groups the report picker, export and filters above the table. The source-row count sits beside the table heading. Reviewed desktop and 390 px browser captures. Both TypeScript checks and five Chromium report, Finance and valuation workflows passed, including keyboard drill-down, source return, export and error recovery.

## M6 final layout verification · 29 November 2026

Reran the full suite on the working tree containing the sidebar and Reports layout changes. All 68 API tests, 12 PostgreSQL integration tests and 20 Chromium workflows passed against the isolated verification environment. Both TypeScript checks and the production build passed. The initial sandboxed runs could not connect to the local services or launch Chromium. The successful runs used the same suites with local access.

The manual demo walkthrough traced both eligible orders to Sales. Main dispatched 10 of 11 mugs. Demo Outlet dispatched both bottles and its one flask in one shipment. Those source quantities agree with the report's one complete order out of two (50%). All five [M6 acceptance groups](m6-dashboards-and-analysis.md#implementation-and-acceptance--29-november-2026) have passed. Production migration and runtime grants remain release steps. Volume and restore checks are scheduled for M8.

## First-dispatch evidence checkpoint · 29 November 2026

Before changing the [M6 first-dispatch report](m6-dashboards-and-analysis.md), saved the verified Reports layout and browser fixture as a Git checkpoint. Expanding Evidence currently prints line IDs, outstanding quantities and dispatched quantities as JSON inside the Source cell. The planned display will identify each sales line and SKU and show its quantities in readable text. The demo baseline is one complete order out of two eligible orders. The presentation change will have its own commit so it can be reversed with git revert.

Implemented the first-dispatch Evidence display after checkpoint `d35c828`. Each line shows its order position, SKU, quantity outstanding before the first dispatch and quantity dispatched. The report resolves labels from the sales order and reads quantities from the original observation. Older API responses can display the line ID when labels are unavailable. Five Reports API tests, the legacy PostgreSQL case, the Chromium Reports workflow, both TypeScript checks and the production build passed. Chromium verified two same-SKU lines on a complete order and a planned split including a line with zero dispatched. Verification used the isolated local environment.

## M5 and M6 screenshot handoff · 29 November 2026

Added 28 PNG captures to the [screenshot walkthrough](../screenshots/README.md#m5-valuation-and-margin). The M5 examples cover both cost methods, freight, transfers, returns, signed close, forwarded amounts, source documents and missing cost. M6 covers each Operations and Finance report, expanded first-dispatch evidence, source navigation, mobile layout, retry and empty results. Three isolated Chromium workflows passed during capture. The separate transfer and return fixtures verified company-wide totals and write-off cost through the posting APIs. The populated demo supplied the two-price and order examples. Deployment and production recovery checks retain their existing milestone status.

## Inventory standards guide through M6 · 29 November 2026

Revised the [standards guide](../output/pdf/pqerp-inventory-standards.pdf) and preserved the baseline comparison in the [page map](inventory-standards-review.md). The guide covers M5 valuation, M6 measures and the evidence a company and its auditor need for statutory use. Reviewed the cited legal and standards material, checked the worked figures against milestone records, rendered all 13 pages and checked page numbering and PDF link annotations. The release remains subject to entity-specific policy, live provider acceptance and production control verification.

## Documentation status through M6 · 29 November 2026

The roadmap opening still stopped at M4, although the later verification entries recorded M5 and M6. Updated the roadmap summary and M6 row, README navigation, milestone handoffs, permissions guidance and screenshot index. The M6 guide now identifies the final tested application revision and clarifies the incoming-stock population and first-dispatch evidence display. The repository maintenance instructions now call for checking current summaries alongside the dated milestone records. Checked the documentation against the [M5 handoff](#m5-main-branch-handoff--29-november-2026) and [M6 acceptance record](m6-dashboards-and-analysis.md#implementation-and-acceptance--29-november-2026), validated local Markdown links and heading targets, and ran the Git whitespace check.

## Shopify intake and pilot release scope · 29 November 2026

Selected Shopify order creation into a native Sales draft for M7. M8 now defines a measured release decision for the inventory pilot, including accounting handoff, recovery targets and evidence. Checked the [roadmap cases](m7-commerce-order-intake.md) against M3 confirmation and dispatch, M4 invoice ownership and the M6 report handoff. These are planning changes. Implementation and pilot evidence are pending.

## Multi-platform order webhook scope · 29 November 2026

Expanded the planned M7 intake to a documented signed webhook for custom senders and a native Shopify adapter feeding the same Sales workflow. Added a two-store acceptance case covering overlapping order IDs, retries and connection credentials. The plan at that point named Shopify first. Reviewed roadmap references and ran the Git whitespace check. Connector implementation and acceptance runs are pending.

## M7 and M8 planning review · 29 November 2026

Aligned import confirmation with existing Sales permissions and distinguished Shopify installation verification from custom sender credentials. Added expected results for interrupted processing, mismatched commercial totals, paid orders, cutover and pause/resume. Checked official Shopify and Business Central guidance and the Dynamics go-live checklist. The [milestone plan](m7-commerce-order-intake.md) at that point recorded a proposed cutover policy awaiting the pilot owner's decision. Reviewed local links and ran the Git whitespace check. Milestone execution and release sign-off remain pending.

## Cutover approved and milestone plans separated · 29 November 2026

The owner approved automatic intake from the cutover instant and individual reconciliation of earlier open orders. Earlier orders can already carry reservations, shipments, invoices and payments. Importing them wholesale risks duplicating those obligations. The [M7 implementation plan](m7-commerce-order-intake.md) applies source creation time across webhook, recovery and replay and tests the exact boundary. The [M8 release plan](m8-pilot-and-release.md) assigns opening reconciliation and sign-off to the merchant and Finance. Splitting the plans gives connector delivery and operational release separate acceptance records. Reviewed local links and whitespace. Implementation, pilot-specific targets and live release evidence remain pending.

## M7 implementation · 29 November 2026

Implemented signed v1 intake and Shopify Admin recovery into native Sales drafts, with connection-scoped identities, original-time cutover, durable receipt, mapping exceptions, replay and audit history. Added an independent WooCommerce shop, native webhook adapter and persistent delivery outbox. The separate store can complete checkout during an ERP outage. The approved planning entries above remain as history. [Acceptance, regression results and remaining provider work](m7-acceptance.md)


## M7 verification and handoff · 29 November 2026

Verified implementation `9d95457818abc4b19fc81d0d7e5204d9819beab2` on isolated PostgreSQL and Chromium. All 69 API, 13 PostgreSQL and 21 browser tests passed, as did both TypeScript checks, the production build and two standalone adapter tests. The real WooCommerce store completed checkout while PQERP was stopped. Recovery from the independent order list and delayed delivery retained one two-unit draft. Shopify installation identity, original-time cutover, recovery, stale events and replay passed against a simulator. Provider-backed Shopify verification remains open pending development-store setup. The [case-by-case acceptance record](m7-acceptance.md) contains expected and observed results, screenshots, debug findings, contract version and [M8 handoff](m8-pilot-and-release.md).

## Sales workspace schema repair · 29 November 2026

Applied missing migrations to three local workspace databases after reproducing a missing commerce table on Sales. The API checks its actual runtime database on startup and retries while migrations or read grants are missing. Sales identifies a failed list in its own panel and lets the operator retry it. Verified existing documents and report queries in the affected organisation. All 69 API, 14 PostgreSQL and 22 Chromium tests passed, along with both TypeScript checks and the production build. Production rollout and Shopify development-store verification remain open. [M7 acceptance and repair evidence](m7-acceptance.md#sales-workspace-repair--29-november-2026)

## Direct WooCommerce webhook setup · 29 November 2026

Added a native WooCommerce connection so a merchant can copy the ERP delivery URL and signing secret straight into the shop’s webhook form. The receiver handles the activation ping, verifies the WooCommerce signature and submits the order to shared Sales intake. Existing Custom adapters remain supported. Native missed-order recovery accepts the WooCommerce REST API v3 order object. Tested implementation `e64956e` with 70 API, 14 PostgreSQL, 23 Chromium and two standalone adapter tests, both TypeScript checks and the production build. An installed WordPress/WooCommerce transport check received HTTP 200 for the ping and HTTP 202 for a signed order. The merchant will save and test their own direct subscription. Provider-backed Shopify and M8 pilot acceptance remain open. [M7 evidence](m7-acceptance.md#direct-woocommerce-setup--29-november-2026)

## Incoming order setup screen · 29 November 2026

Clarified that the store sends orders to the PQERP receiving URL. Added sender-specific instructions, grouped connection settings and mappings, separated action buttons and displayed mapped record names. Successful setup collapses the creation form to reveal the connection. Updated the [redacted walkthrough](../screenshots/78-woo-direct-setup.png). The two commerce browser cases cover the mapping name, setup, replay, mobile panel width and button spacing. Both TypeScript checks and the production build were run. [M7 acceptance](m7-acceptance.md)

## Mapping selection and replay feedback · 29 November 2026

The intake mapping form previously selected the first available record when switching types. On Fieldstone order 37 this saved BAG for the store reference MUG. The form now suggests a unique exact name or SKU match, clears the previous choice when the reference or type changes, and otherwise requires an explicit target. The selected connection refreshes while processing is pending so an operator can see the outcome after replay. Corrected the local test connection and verified its linked draft contains three mugs, zero reserved and zero shipped. Browser regression covers unmatched references, an exact SKU match and the linked draft appearing without a manual refresh. [M7 acceptance](m7-acceptance.md)

## Automatic first order · 29 November 2026

Removed routine customer, warehouse and SKU mapping from new store setup. The default cutover is server time at connection. Confirm the warehouse once. Explicit mappings take priority, unknown items enter review and a correcting mapping triggers retry. The queue refreshes while open. Verified first checkout from an independent disposable WooCommerce store, automatic customer creation, draft contents, duplicates, guest handling and correction of a held SKU. All 70 API, 14 PostgreSQL, 23 Chromium and two adapter tests passed, as did both TypeScript checks and the production build. Shopify development-store verification remains pending. [M7 evidence](m7-acceptance.md#first-checkout-from-scratch--29-november-2026)

### 2026-11-30 — Order intake copy feedback

Copy URL and Copy credential now show “Copied” on the selected button for 2.5 seconds after a successful clipboard write. A failed write displays manual-copy instructions beside that button. Both TypeScript checks passed. The targeted Chromium connection-setup test passed with an isolated clipboard, checking the two values, confirmation, reset and failure feedback. The full regression suite was not rerun for this UI change. [M7 acceptance](m7-acceptance.md)

### 2026-11-30 — Sales allocation feedback

A confirmed order with waiting demand gave no visible result when its warehouse had no available units. The Sales detail now reports the checked warehouse or the quantities newly reserved per SKU. Verified order 41 through read-only Sales and Inventory requests. Both TypeScript checks and both Sales browser tests passed. The browser workflow covered zero available, replenishment, allocation and subsequent shipment in a separate organisation. The full suite was not rerun. [Sales workflow](m3-purchasing-and-sales.md)

### 2026-11-30 — Sales order detail layout

Imported orders show the store order number in the heading, with the store name below and the internal reference available under Order history. Allocation results have spacing and a shaded background below the actions. Both TypeScript checks and four Sales and commerce browser tests passed, including the imported heading at desktop and phone widths. The full suite was not rerun. [M7 handoff](m7-acceptance.md)

### 2026-11-30 — Sales order audit details

Sales order history now displays the recorded quantity and SKU per affected line, alongside the reason, actor and timestamp. Earlier cancellation events use the same stored evidence. The Fieldstone read-only check confirmed two distinct cancellation quantities. Both TypeScript checks and all four Sales and commerce browser tests passed, including two partial cancellations with separate reasons. Full regression was not rerun. [M3 Sales workflow](m3-purchasing-and-sales.md)

### 2026-11-30 — Full regression after manual Sales testing

Verified the local Sales and commerce UI changes against a fresh API, production web build and verification database. All 109 automated tests passed across HTTP API, PostgreSQL, Chromium and adapter suites. Both TypeScript checks passed. Live Shopify and M8 remain open. [Test environment and acceptance record](m7-acceptance.md#sales-and-intake-ui-regression--30-november-2026)

### 2026-11-30 — Commerce scope and handoff review

Delivered inbound contract v1, Shopify adapter with simulated provider coverage, native WooCommerce intake, and an independent adapter and standalone test shop. The shared worker applies cutover, creates Sales drafts, records exceptions and supports replay and recovery. Follow-up fixes covered workspace readiness, first-order matching, copy confirmation, allocation results, order identification and line-level cancellation history. The local Fieldstone checkout and order history provided merchant-side evidence. The final working-tree regression passed 70 HTTP API, 14 PostgreSQL, 23 browser and two adapter tests, both TypeScript checks and the production build. [Case-by-case results](m7-acceptance.md) · [Operator walkthrough](../screenshots/README.md)

Reviewed the roadmap against delivered behaviour and recorded staged expansion options and owner decisions. Live Shopify testing is deferred by the owner. The M8 release rehearsal was pending at this review. At review, the branch was four commits ahead of its remote with subsequent UI, tests and records still in the working tree. This planning update changes documentation only. [Proposed expansion](m7-commerce-order-intake.md#proposed-expansion--30-november-2026)

### 2026-11-30 — Commerce expansion policy and audit plan

Refined the earlier recommendation to review all shop changes. The new proposal applies supported changes automatically to untouched drafts and routes changes affecting local commitments to review. Documented the affected screens, per-line audit evidence, stale-delivery and concurrent-confirmation rules, and a five-to-three-unit cancellation acceptance case. Owner approval for implementing Stage 1 and its automatic draft-change policy is pending. Later outbound stock, fulfilment and financial permissions remain separate decisions.

Checked repository Markdown for current M7 scope, operator instructions, module boundaries and release status. Updated the README, roadmap, M6 reporting scope, M7 plan and acceptance introduction, standalone store recovery guide and M8 handoff status. Existing change notes and dated acceptance runs preserve the historical results. This documentation-only pass checked local Markdown links and diff whitespace. [Stage 1 plan and logging requirements](m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan)

### 2026-11-30 — Read-only boundary for real Shopify tests

The owner excluded writes to the live store. Reviewed the adapter’s shop identity, order lookup and recovery queries against Shopify’s access-scope guidance. The connector checks shop identity and does not inspect granted scopes today. Real orders can still create local intake evidence and Sales drafts. Recommended a dedicated read-only installation, scope verification and isolated PQERP workspace. This was a source and documentation review. No live installation or token was accessed. [Commerce decision](m7-commerce-order-intake.md#proposed-expansion--30-november-2026)

### 2026-11-30 — Owner selects read-only commerce analytics

Narrowed the expansion to WooCommerce order reconciliation, demand and availability reporting, sales and collection analysis, and a stock comparison preview. This supersedes the earlier recommendation to automatically correct untouched drafts. Shopify live testing and external writes are deferred. The existing v1 intake and manual recovery procedures still apply. Updated the roadmap and operator-facing summaries and checked diff whitespace. This entry records a scope decision. The four deliverables await implementation and testing. [Implementation and acceptance plan](m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan)

### 2026-11-30 — Standalone store kept local

Removed the standalone WooCommerce test project from the current branch snapshot and added its directory to Git ignores. The local installation and its existing orders are preserved. Earlier published revisions contain the previously tracked setup files. The ERP receiver, its tests and the redacted operator walkthrough remain part of PQERP. [M7 acceptance](m7-acceptance.md)

### 2026-11-30 — Manual order recovery across stores

Switching WooCommerce connections kept the previous store’s unsent recovery JSON in the form. A Chromium regression reproduced this with two test connections. Changing the source now clears that form, and pausing a connection disables manual recovery there. Both TypeScript checks and all four commerce and Sales browser tests passed. The full suite was not rerun for this UI fix. [M7 operator procedure](m7-acceptance.md#operator-procedure)

## WooCommerce comparison and commerce reports · 30 November 2026

Implemented the agreed read-only [M7 expansion](m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan). Order intake now compares WooCommerce observations with native orders and retains scan checkpoints, failures and historical findings. Operations shows pending and confirmed demand and warehouse stock differences. Finance distinguishes upstream payment status from posted invoices, credits, receipt allocations and refunds by currency. Added the comparison migration, restricted runtime grants, report permission checks, operator guide and screenshot.

The isolated verification run passed 70 HTTP API tests, 15 PostgreSQL tests, 24 Chromium tests, two adapter tests, TypeScript checks and the production build. Provider comparisons used simulated WooCommerce reads. Live read-key verification, deployment and Shopify development-store testing remain open. [Case-by-case results](m7-acceptance.md#woocommerce-comparison-and-analytics--30-november-2026)

### 30 November 2026 · WooCommerce read credentials in store settings

Sales intake admins can test and save their store URL and WooCommerce Read key in Connection settings. The comparison worker loads encrypted per-store credentials from the database. Replacing credentials requires successful orders and products reads. Verified the migration on the local verification database, the PostgreSQL comparison regression, three commerce browser cases, both type checks and the web build. Live merchant verification remains open. [M7 acceptance](m7-acceptance.md#store-credentials-in-connection-settings--30-november-2026)

### 30 November 2026 · Private Fieldstone HTTPS verification

Enabled a certificate-scoped loopback endpoint on the local verification API for testing WooCommerce reads. Checked TLS, orders and products responses with dummy credentials, rejection on another port and in production, TypeScript and the Chromium connection form. Successful merchant authentication remains pending. [M7 acceptance](m7-acceptance.md)

### 30 November 2026 · Saved WooCommerce settings and comparison labels

Configured stores show the verified read-access state, saved address and stock coverage. Administrators can open or cancel credential replacement. Quantity findings in current results and scan history identify the PQERP quantity after cancellations. Both type checks, the web build and three commerce Chromium cases passed. [M7 acceptance](m7-acceptance.md#connected-store-settings--30-november-2026)

### 30 November 2026 · Order intake lists

Sales intake shows saved source mappings first. Add mapping opens the editor, which uses the same Store reference label as the list. Received orders groups order links with import status and review reasons. Type checks and three commerce Chromium cases passed on the local preview. [M7 verification](m7-acceptance.md)

### 30 November 2026 · M7 implementation close

Recorded the delivered intake, reconciliation, Operations and Finance workflows and the Fieldstone manual results. WooCommerce passed against a real local store, including the MUG stock difference of +1. Shopify has simulator coverage. Other platforms using the custom webhook contract await live verification. The close records earlier automated runs and the merchant walkthrough. Documentation links and diff whitespace were checked for this entry. At M7 close, M8 was deferred. [Scope, verification and remaining release work](m7-acceptance.md#milestone-close)

### 30 November 2026 · Project license

Adopted the [MIT License](../LICENSE) for PQERP and added the SPDX identifier to the root, API and web package metadata. Verified the README license link and matching lockfile entries.

### 30 November 2026 · M8 Fieldstone rehearsal

Completed the isolated M8 Fieldstone rehearsal on merged PR #1 revision `c02593792a1af58c76d6a3c353f4bc80561bfb2f`. The owner selected synthetic Fieldstone WooCommerce intake at Main for rehearsal and will choose the live merchant separately. Cutover was 11:06:05 Asia/Kolkata (05:36:05 UTC). The isolated run covered opening stock and cash, a partly shipped and billed earlier order, an exact-cutover order through payment, independent approval, denied access, a populated migration, operator-visible failure, missed-order recovery and pause/resume. Both TypeScript checks, production build, 70 HTTP, 15 PostgreSQL, 24 Chromium and two adapter tests passed.

All 95 scheduled orders reached Sales in 1.020 s or less (p95 0.977 s, target 60 s). Backup age was 190.98 s against a five-minute limit. Restricted service and balances were verified in 2.92 s and replay reconciled in 36.324 s against a 30-minute recovery target. All 45 table hashes matched the backup. After pause/resume, 99 eligible orders and the earlier held order were accounted for with zero missing or duplicate orders. Thirty-one post-backup drafts acquired new internal IDs. Both invoices, stock movements and cash postings reconciled. Production is on hold pending merchant selection, live settings and targets, signed openings, deployment recovery and support verification, and explicit owner approvals. [M8 criteria](m8-pilot-and-release.md) · [Acceptance record and measured results](m8-acceptance.md)

### 30 November 2026 · M8 status audit

Updated the README, roadmap, milestone handoffs, release guide and evidence indexes to show the completed Fieldstone rehearsal and pending live pilot. Reviewed the dated planning and verification logs against the [M8 acceptance record](m8-acceptance.md). Checked current status wording, repository links and diff whitespace. This documentation correction reuses the recorded test results.

## 6 December 2026 · M9 local implementation

Corrected malformed and oversized request responses, restored custom assignments to Owner history, distinguished pending Finance data from empty results and exposed delegated return approval separately from physical posting. Preserved write-off, count and Finance controls. No schema change. Both type checks, 15 Playwright cases and three integration cases passed. Owner walkthrough, broader regression and production release remain open. See [M9 decisions, tested revision and acceptance checklist](m9-review.md#local-verification).

## 6 December 2026 · M9 owner acceptance and close

The owner accepted revision `4218cfc` after checking role history, restoring the reviewer grant, authorising and cancelling one supplier return and completing the Finance walkthrough. RB-208 returned to three eligible units without a new stock movement. The [acceptance record](m9-review.md#owner-acceptance) distinguishes manual evidence from the 18 passing automated cases and two type checks. It records two usability follow-ups for later decisions. Reviewed permissions, database workflows, the screenshot walkthrough and standards scope. No valuation or statutory policy changed. The M8 production hold remains in force.

## 6 December 2026 · M10 planning

Recorded the restricted Inventory display and ADR-02 lock contention against merged revision `4d370bc`. The [M10 plan](m10-inventory-and-webhooks.md) separates the permission display fix from webhook admission and defines regression, rollback and acceptance checks. Planning only. M9 remains closed and production remains on hold.

## 7 December 2026 · M10.1 inventory visibility

Stock screens now use a minimal organisation-scoped SKU list under inventory viewing. Inventory report selectors use the same list for inventory viewers. Catalogue, draft and posting controls respect their separate grants. The original browser test exposed Create SKU to a restricted viewer. After the fix, 17 focused browser cases passed, including retry, zero stock, cross-organisation denial, revocation and delegated return navigation. No migration or stock calculation changed. Combined verification and owner checks remain in the [M10 record](m10-inventory-and-webhooks.md#acceptance-record).

## 7 December 2026 · M10.2 webhook locking and combined checks

Invalid deliveries now fail before the connection write lock. Signed writes recheck the locked sender and current credentials. The WooCommerce handshake remains read-only. Corrected nested commerce test execution and verified actual fixture results. All 28 Playwright cases, 16 top-level integration cases, both type checks and the web production build passed. The [M10 evidence and remaining checks](m10-inventory-and-webhooks.md#acceptance-record) include before/after timings and the owner walkthrough. Live deployment remains on hold.

## 7 December 2026 · M10 owner acceptance and close

The owner confirmed the Returns reviewer sees nine blue mugs at Main with movement history and no unauthorised creation or stock action buttons. Receipts of six and four less one dispatched return reconcile to nine. The earlier empty display was reproduced on M9. The [M10 acceptance record](m10-inventory-and-webhooks.md#owner-acceptance) records the final screenshot observations, independent role comparisons, lock timings, 28 browser cases, 16 integration cases, type checks, build and limitations on revision `0159261`. Both fixes are accepted. Production approval remains under M8.

## 7 December 2026 · M11 quantity calculations started

Added an internal calculation for current availability, unreserved confirmed demand and separate confirmed and draft purchase quantities. No live workflow or stored data changed. Five synthetic tests and a focused strict TypeScript check passed. Buying decisions, integration and acceptance remain open. See the [M11 decisions and verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record).

## 7 December 2026 · M11 reorder decisions

Implemented the [approved trigger and quantity calculation](m11-replenishment-and-procurement-planning.md#decision-record) internally for configured rows. Seven synthetic tests and focused strict TypeScript checking passed. Draft overlap handling remains open. No live workflow changed.

## 7 December 2026 · M11 owner decisions after comparison

The [approved buying rules and rationale](m11-replenishment-and-procurement-planning.md#approved-buying-rules) retain reorder to target as the default, add policy choices per SKU and warehouse, distinguish immediate shortages from buying needs and settle the earlier draft overlap question through guided reconciliation. Remaining details are listed in the milestone. Documentation only. Checked local links and whitespace. No application tests rerun or new behaviour released.

## 7 December 2026 · M11 local implementation ready for owner review

Implemented the five-tab Replenishment workspace, disabled initial policies, immediate shortages, supplier rules, warehouse comparisons and reviewed grouped native drafts. History preserves decisions and links. Manual PO creation, confirmation and cancellation coordinate with planning submissions. No automatic confirmation, stock posting or Finance draft creation. Added two additive migrations and updated grants, workflow maps and walkthrough screens.

Both type checks, production build, 13 calculation tests, 15 selected PostgreSQL tests and all 30 Chromium cases passed. [Verification, decisions and open release work](m11-replenishment-and-procurement-planning.md#verification-and-release-record). Owner acceptance, deployment checks and merge remain pending.

## 7 December 2026 · Replenishment labels

Removed the development milestone from the shared low-stock label and clarified draft coverage in Overview. Cards, bars and the Planning dropdown use the same business terms. Refreshed walkthrough screenshots. Build, type checks and both focused Chromium cases passed. [Verification and remaining acceptance](m11-replenishment-and-procurement-planning.md#verification-and-release-record).

## 7 December 2026 · Explicit SKU selection

Replenishment now shows the active SKU and product name. Typing searches without changing counts. Selecting one result filters by ID across Overview, Planning and Policies. All SKUs resets the selection. Updated walkthrough images and browser coverage for ranking, keyboard selection, empty results and reset. Both focused browser cases, type checks and build passed. Full regression predates this change. [M11 verification and remaining checks](m11-replenishment-and-procurement-planning.md#verification-and-release-record)

## 7 December 2026 · Awaiting delivery

Added a separate Overview count, warehouse bars and Planning filter for outstanding confirmed supply. Planning summaries show units due. A covered requirement can now show zero to buy alongside an outstanding delivery. Updated screenshots and verified both focused browser cases, type checks and production build. [M11 verification and remaining acceptance](m11-replenishment-and-procurement-planning.md#verification-and-release-record)

### 7 December 2026 — M11 verification rerun

Both type checks and 13 unit, 15 selected integration and 30 browser tests passed. See the [M11 review update](m11-replenishment-and-procurement-planning.md#7-december-2026-review-update) for partial receipt evidence and outstanding manual checks. Owner acceptance remains pending.

### 7 December 2026 — Receipt and replenishment usability

Separated receipt cancellation from posting and editing. Clarified warehouse counts, active SKU selection, duplicate labels, expandable rows and disabled planning. Updated the [issue log](other_ui_issues.md) and walkthrough. The production build, type checks and three focused browser tests and the full 30-test browser rerun passed, including receipt spacing at 320 and 1280 pixels. See [M11 verification](m11-replenishment-and-procurement-planning.md#7-december-2026-ui-follow-up) for remaining acceptance work.

### 7 December 2026 — Shorter warehouse chart guidance

[Replenishment Overview](m11-replenishment-and-procurement-planning.md) now keeps the bar instruction visible and places counting rules under How counts work. Calculations are unchanged. Updated the walkthrough. The web build, both type checks and both replenishment browser tests passed, including keyboard expansion and collapse at 320 pixels. All 30 browser tests passed on the subsequent full rerun. Owner review remains pending.

## 7 December 2026 · M11 implementation pushed

Verified GitHub branch `codex/m11` at `1a6a881`. See the separate [feature change log](m11-changes.md) and [fix log](m11-fixes.md). The [milestone record](m11-replenishment-and-procurement-planning.md#verification-and-release-record) retains earlier evidence and outstanding acceptance work. This documentation follow-up changes no application behaviour.

### 7 December 2026 — Python API regression coverage

Added nine [M11 pytest cases](m11-replenishment-and-procurement-planning.md#python-api-regression-coverage) and documented the focused command. Corrected an existing fulfilment test that depended on row order. Both lines are now checked by position. All nine focused cases and the final full suite of 79 passed on isolated synthetic data. No application changes. Owner acceptance and release checks remain pending.

## 7 December 2026 · M11 authorised for merge

The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) following review of `c3f9aaf`. Fresh migrations and all 22 PostgreSQL integration cases passed. Updated the [verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record), roadmap and current guides. Outstanding manual evidence and the separate production hold remain documented.

## M10 pytest coverage · 7 December 2026

Added separate regressions for restricted inventory reads and webhook row locking. Both passed twice on an isolated local database. Both existing commerce pytest cases also passed. The lock check requires explicit database access. See the [M10 follow-up](m10-inventory-and-webhooks.md#pytest-follow-up--7-december-2026) for setup, evidence and limits. Application behaviour and milestone acceptance are unchanged.

## 7 December 2026 · End-to-end screenshot gallery

Added [149 current application captures](../screenshots/current/README.md) in 14 chapters against application sources matching main revision `413d62f`. Preserved earlier screenshots. All 30 instrumented Chromium scenarios passed locally using synthetic data. Additional captures include [policy to delivery](../screenshots/current/replenishment/README.md) and [two-warehouse draft reconciliation](../screenshots/current/replenishment-review/README.md). The latter stops before submission. Narrow browser captures and simulated failures are identified separately from live use. No application behaviour or formal acceptance status changed.

## 11 December 2026 · GitHub Actions CI

Pull requests targeting main and pushes to main run the build and regression suites with isolated PostgreSQL. CI applies the documented grants from a shared SQL file and runs the API as the restricted login. The first hosted run passed. Staging host selection and deployment remain open. [ADR-21 verification and test counts](review/findings/adr-21-setup-and-continuous-integration.md) · [M8 release gates](m8-acceptance.md)

## 18 December 2026 · Replenishment after a count and supplier edits

Planning keeps negative availability visible when a count falls below reservations. Supplier preferences and constraints return 404 for missing or out-of-scope SKUs and suppliers before any change. No schema, stock posting or permission changes. Local build, type checks, 36 Node cases, 84 API cases and 30 Chromium cases passed. Production and manual checks remain open. [M11 evidence and release limits](m11-replenishment-and-procurement-planning.md#verification-and-release-record)

## 21 December 2026 · Node.js 24.24.0 development and CI

Pinned the development and CI runtime via `.nvmrc`. The Reports browser test now waits for the stock minimum editor to close before switching reports. The Mac and Linux comparisons passed the build, type checks and all 150 tests per configuration. Local TLS and rollback checks passed. See the [verification record](node24-upgrade-log.md#verification-results) for the initial intermittent failure, unchanged audit findings and pending hosted checks. The [M8 production hold](m8-acceptance.md) continues.

## 21 December 2026 · Report refresh, panel recovery and invoice validation

[Inventory](plan.md), [Purchasing and Sales](m3-purchasing-and-sales.md), [Finance](m4-finance.md) and [Reports](m6-dashboards-and-analysis.md) now reject incomplete reads on the affected screens. Purchase orders gained a retry button. Stock reports discard stale reads when a minimum saves. Invoice setup checks the series before submission.

[Local acceptance](review/findings/2026-12-21-frontend-issues.md#resolution-history) records the tested revisions, production build, type checks, 36 Node tests, 84 HTTP tests, 37 browser tests and 21 repeated checks. Hosted CI and other browser engines remain unverified. Permissions, stored evidence and posting rules are unchanged.

## 21 December 2026 · Recovery after a previously successful read

[Sales](m3-purchasing-and-sales.md) labels cached orders when refresh fails. [Billing and Cash & Bank](m4-finance.md) withhold empty summaries until a successful read. Incomplete finance dates now trigger a recoverable error. The [UI-02 follow-up](review/findings/2026-12-21-frontend-issues.md#resolution-history) records the build, type checks, 164 passing local tests, narrow viewport checks and remaining hosted verification.

## 21 December 2026 · Hosted Node and frontend checks

[GitHub Actions verified the pinned Node runtime](node24-upgrade-log.md#hosted-verification) and all 164 tests on `d580fc7`. The M8 production hold continues.

## MVC audit · 23 December 2026

Separated request handling and database work in Replenishment, Organization access, Finance, Commerce and Reports. Moved staff activation handling into the organization controller and retained the existing public setup path. Added three architecture tests. The [audit and acceptance record](mvc-audit.md#acceptance-record) covers 88 route comparisons, the production build, type checks and all 167 passing local tests. Hosted CI and review remain pending. [Roadmap](plan.md#mvc-structure) · [M11 buying rules](m11-replenishment-and-procurement-planning.md#approved-buying-rules)

## MVC follow-up · 23 December 2026

Moved membership checks, isolation and valuation retries into the authorization model. Separated planning access rules, webhook admission and the staff activation route from HTTP request handling. The [acceptance record](mvc-audit.md#acceptance-record) covers the production build, type checks, route comparison and 168 passing local tests, including a new staff routing check. Hosted CI and review remain pending. [Roadmap](plan.md#mvc-structure)
