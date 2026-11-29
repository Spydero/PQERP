# Development change notes

Record dated fixes, pilot observations and their verification here. The [roadmap](plan.md) holds milestone decisions and the initial acceptance runs. Earlier onboarding entries are in the [onboarding change log](onboarding-change-log.md). The [database workflow map](database-workflows.md) follows records between modules.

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

Expanded the planned M7 intake to a documented signed webhook for custom senders and a native Shopify adapter feeding the same Sales workflow. Added a two-store acceptance case covering overlapping order IDs, retries and connection credentials. M8 retains Shopify as its first pilot. Reviewed roadmap references and ran the Git whitespace check. Connector implementation and acceptance runs are pending.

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
