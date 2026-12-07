# M11 · Replenishment and procurement planning

[Current owner decisions and rationale](#approved-buying-rules) · [Remaining questions](#owner-decisions-still-open) · [Verification](#verification-and-release-record)

## Decision record

**7 December 2026 · Initial decision.** The owner approved the direction and a separate Replenishment section. The initial proposal explored a wider range of options.

**7 December 2026 · Scope approved.** The owner selected only the nine capabilities and three charts below, with five tabs and quantity-based planning. This decision supersedes broader design suggestions. Vendor examples are research only. The owner will decide business rules. Technical details and acceptance scenarios remain proposals. Implementation requires separate authorisation. Nothing has shipped or been tested for M11. [Roadmap](plan.md) · [M8 release hold](m8-acceptance.md).

**7 December 2026 · Implementation authorised.** The scope decision above records the earlier planning state. Stage 1 has begun with an internal calculation over already scoped lines. Buying rules remain open. No workspace, API, database read or posting path is connected yet.

**7 December 2026 · Owner decisions 1A and 2A.** Keep the M6 minimum warning independent. For configured rows compare available minus unreserved confirmed demand plus outstanding confirmed purchases against the reorder level. Only strictly below triggers replenishment to target. Equality does not trigger. This quantity is before supplier constraints. A draft is never confirmed incoming. At this decision, worksheet overlap handling was still open. See the subsequent decision below.

**7 December 2026 · Guided reconciliation approved (3C, previously F).** Show the original requirement, relevant open Purchasing drafts for the SKU and destination, the remaining quantity if those drafts proceed and an editable buyer selection. Require explicit review before creating overlapping drafts. Keep drafts separate from confirmed incoming. Do not merge or modify existing drafts automatically. Recheck changed evidence on submission. Implementation and acceptance remain pending.

## Approved buying rules

**7 December 2026 · Owner approved 1C, 2B and 3C.** These decisions supersede the earlier single-policy proposal, retain its calculation for the default policy and confirm guided reconciliation. The reasons below summarise the owner's discussion. Earlier entries describe the decisions at the time. These rules are approved for development. Only the underlying quantity calculation and standard trigger have initial unit coverage.

### 1C · One policy per SKU and warehouse

The owner wanted the business to choose its trigger while retaining a standard approach wherever it fits. The same product may be routinely stocked at Main and bought only against demand elsewhere. The owner requested evidence that established systems support both approaches before choosing flexibility. [Dynamics 365 coverage settings](https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/coverage-settings) support defaults and local exceptions. [Business Central planning parameters](https://learn.microsoft.com/dynamics365/business-central/design-details-planning-parameters) distinguish fixed quantities and replenishment to a maximum. PQERP adopts the policy choice without their scheduling machinery.

| Selection | Approved behaviour before supplier constraints |
|---|---|
| Reorder to target (default) | When planning balance is strictly below the business's reorder level, suggest the positive gap to target. Equality does not trigger. |
| Fixed quantity | When below the configured reorder level, suggest the configured quantity. Handling a shortage larger than one batch remains open. |
| Demand only | Suggest only the uncovered confirmed requirement, equal to the positive deficit in planning balance. No buffer target. |
| Disabled | Generate no buying suggestion for this pair. Existing operational reports remain available. |

The default describes the standard choice. Activation for previously unconfigured items still requires a decision. Keep the existing M6 minimum and its warning independent. All policies share the same evidence, permissions and Purchasing handoff.

### 2B · Show immediate shortage alongside planning balance

The owner retained quantity-only planning and wanted to avoid the complexity of lead times and forecasts. Incoming purchases can cover demand in total while staff still lack goods to ship today. Show both answers without promising a delivery date.

- Available = on hand less Returns Hold and reservations.
- Unreserved demand = outstanding confirmed sales quantities less their existing reservations. This avoids subtracting reserved demand twice.
- Immediate shortage = the greater of zero and unreserved demand less available.
- Planning balance = available less unreserved demand plus outstanding confirmed purchases. Keep negative balances visible. Drafts and possible transfers do not count as confirmed supply.

For example, 20 available, 40 unreserved demand and 50 incoming mean an immediate shortage of 20 and a planning balance of 30. The shortage alone does not trigger a second purchase. Existing allocation and receipt rules continue to apply.

### 3C · Guided reconciliation of existing drafts

The owner valued buyer flexibility when a draft already exists. A buyer may still need another supplier or additional units. A blanket block would prevent legitimate purchases, while ignoring earlier drafts risks buying twice. Keep intentions separate from commitments and let the buyer review the evidence.

Show the original requirement, linked open draft quantities across suppliers for this SKU and destination, remaining gap if those drafts proceed and editable buyer quantity. For a requirement of 50 and drafts of 30, show 20 remaining. If drafts total 60, show zero remaining and 10 excess. These figures explain coverage without deciding the final order. Allow skipping or choosing another quantity. Require explicit review before submitting an overlap. Recheck for concurrent changes and preserve the reviewed decision in history. Never silently merge, amend, confirm or cancel drafts. Use existing Purchasing drafts and approvals. Finance is unchanged.

## Approved scope

| Tab | Capability | Intended output |
|---|---|---|
| Overview | 1. Replenishment dashboard | Warehouse shortages and buying requirements with links to supporting rows |
| Planning | 2. Purchase recommendations | Explain quantities using current stock, demand and outstanding purchases |
| Planning | 3. Warehouse alternatives | Show possible internal sources for review. No transfer creation or posting here |
| Procurement | 4. Procurement worksheet | Review selected quantities, suppliers, prices and estimated expenditure |
| Procurement | 5. Grouped purchase draft creation | Create ordinary Purchasing drafts and return their references and links |
| Policies | 6. Stock policies | Minimum, reorder level and target quantity by SKU and warehouse |
| Policies | 7. Supplier preferences | Help the buyer select a supplier |
| Policies | 8. Order constraints | Minimum purchase quantity and order multiple in existing base units |
| History | 9. Planning history | Trace recommendations, decisions, overrides, policy changes and resulting drafts |

**Draft boundary.** The worksheet is a review step. Its only transactional output is the existing Purchasing purchase order draft. No separate draft system, Finance draft, supplier bill, invoice or new approval stage. Existing manual Purchasing remains available. Confirmation, receiving and Finance continue through their current workflows.

## Research and business purpose

A buyer currently compares several reports, checks outstanding orders and re-enters quantities in Purchasing. The business question is which shortages need action, what could already cover them and what purchase to prepare today. A useful result may be to buy nothing. The following vendor documentation was consulted on 7 December. Benefits are expected mechanisms, without measured PQERP savings.

| Reference | How it works | Practical lesson |
|---|---|---|
| [Zoho Inventory](https://www.zoho.com/us/inventory/help/items/replenishments.html) | Location rules, reorder and maximum levels, periodic checks, preferred vendor or source location and pending replenishments for purchases or transfers | A buyer can review exceptions together and consider internal supply before spending cash. Supplier defaults save typing but do not establish price or availability. |
| [SAP Business One](https://help.sap.com/docs/SAP_BUSINESS_ONE/68a2e87fb29941b5bf959a184d9c6727/44e9d8df694103fce10000000a1553f6.html) | Planning produces editable order recommendations from which users generate documents | Review quantities and destinations together before making commitments. A full manufacturing planning engine adds little for the current retailer. |
| [Odoo replenishment report](https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html) | Upcoming demand, lead times and rules inform a working list. Buyers can temporarily hide an item | Timing matters. A late delivery may leave an urgent order uncovered. Deferral needs visible reasons and a return date if adopted. |
| [Business Central](https://learn.microsoft.com/en-au/dynamics365/business-central/production-about-planning-functionality) | Buyers review worksheet suggestions and choose actions to carry out | Separate calculation, adjustment and execution. Show existing supply before proposing more. Avoid automatic amendments to confirmed orders. |

Measure usefulness in a pilot by timing the same buying exercise with reports and with planning, comparing omitted demand, duplicate proposed lines and manual re-entry. Track overrides and reasons to learn where policy fails. Stockouts and cash savings need longer observation and a comparable baseline.

## Existing behaviour and constraints

Baseline GitHub main `82d44ea`. [M6](m6-dashboards-and-analysis.md) reports current shortages. [Report implementation](../apps/api/src/modules/reports/inventory.ts) and [UI](../apps/web/src/views/reports/Reports.tsx) distinguish Below minimum, Needs stock and Incoming stock. A floor is optional per organisation, warehouse and SKU. Equality clears the current warning. Available equals on hand less held and reserved. Incoming remains separate. [M3](m3-purchasing-and-sales.md) owns purchasing, explicit allocation, shipments and returns. [Purchasing implementation](../apps/api/src/modules/purchasing/models/orders.ts) and [schema](../apps/api/prisma/schema.prisma) already distinguish draft, confirmation and outstanding quantities. PO lines have quantities and prices but no promised arrival schedule. A quantity comparison alone cannot promise a delivery date.

Preserve all these definitions, count and arrival reviews, immediate transfer rules, explicit sales allocation, commerce draft and replay rules, M9 delegated grants, M10 restricted selectors and all Finance approvals. No new stock ledger, external order transmission, payment, reservation, receipt, tax, COGS, valuation or signed-close effect from planning. Existing PO confirmation, receipt and downstream evidence continue unchanged.

## Proposed presentation within the approved scope

Use the existing workspace shell, organisation selector, source links and back navigation. Filter by warehouse and SKU. Show the calculation time. Keep missing inputs distinct from zero. Present one row per SKU and destination with units, availability, demand, incoming, related open drafts, applicable policy and explanation. Keep unallocated sales demand distinct from a physical shortage.

### Approved charts

1. **Warehouse stock health.** Compare counts of SKU/warehouse pairs by condition. Link to matching rows. Avoid stacking overlapping counts.
2. **Product supply and demand breakdown.** Explain one location and SKU in base units. Show current available stock, eligible demand, outstanding supply, policy gap and order adjustments. No timeline or future availability promise.
3. **Estimated procurement expenditure by supplier.** Use reviewed quantities and entered prices in organisation currency. Identify incomplete totals. No assumed valuation price or financial posting.

Chart series and calculations await rule approval. Keep filters, permissions and calculation time consistent with source rows. Provide text equivalents and keyboard access. Avoid colour-only status. Stack filters on mobile and expand evidence vertically. Check 320, 390 and desktop widths, long identifiers, zoom, touch spacing, contained scrolling, empty, loading, denied, stale, error and retry states.

## Worked example for reorder to target

Illustrative quantities only. Main has 30 on hand, 5 held and 15 reserved, leaving 10 available. Confirmed sales still require 23 units including the same 15 reserved. Only 8 are additional unreserved demand. All 8 could fit today, subject to explicit allocation. A confirmed PO has 20 outstanding. Assume a reorder level of 25 and the buyer wants 50 free after demand and counts all confirmed incoming.

| Step | Units remaining |
|---|---:|
| Available today | 10 |
| Allow for 8 additional units | 2 |
| Include 20 outstanding | 22 |
| Add an illustrative requirement of 28 | 50 |

Under this illustration a draft for 28 changes neither today's 10 available nor confirmed incoming. If 12 units could safely move from another warehouse, a reviewed alternative could be 12 transferred and 16 purchased. Never subtract a hypothetical transfer silently. The balance of 22 triggers buying at 25. At a reorder level of 22 there would be no suggestion. Show the trigger and the sizing calculation separately.

For the default policy, use the following evidence. Derive remaining confirmed demand from ordered less shipped and cancelled, then remove still-reserved units once. Distinguish unreserved demand from shortage after free stock. Derive outstanding confirmed supply from ordered less received and cancelled. For an eligible row compare target with available less eligible unreserved demand plus eligible supply. Floor the proposed purchase at zero before any approved order constraints. Show any uncovered quantity. Flag inconsistent evidence. Never silently replace inaccessible inputs with zero.

## Daily workflow and exceptions

1. A buyer opens current exceptions. A below-minimum row already covered by incoming can still warn in M6. Show why another purchase may be unnecessary. If stock can already cover waiting demand, link to Sales for explicit allocation.
2. Inspect partial receipts, cancellations, returns, newly released reservations, draft overlaps and possible internal alternatives. Avoid promising the same donor surplus twice. Keep transfers advisory in the first release. Recalculate after real transfers.
3. Follow [native Purchasing](../apps/api/src/modules/purchasing/models/orders.ts). Group by supplier and destination in organisation currency. Respect the 50-line limit, required references, quantities and prices. Resolve oversized groups before submission. Select lines, review supplier choices, edit quantities and inspect differences. Missing supplier, price or reference leads to a clear correction path. Never infer a current price from valuation. Keep incompatible groups separate. Prevent invalid quantities and archived destinations.
4. Recheck evidence before creating drafts. Show changes and request renewed review where material. Prefer an atomic submission for a bounded selection. On failure return actionable line errors with no partial success. If separate submissions are chosen, identify each committed group and retry only unresolved groups.
5. Reopen the linked drafts in Purchasing. Existing approvers decide confirmation independently. Subsequent edits, cancellation, confirmation and partial delivery update current planning on refresh. Keep the original decision intact.

## Permissions, data and technical design

Follow [permissions](permissions.md), [database workflows](database-workflows.md) and repository AGENTS.md. Keep the Next.js, Express and Prisma/PostgreSQL structure. No new service required.

- Check current membership and organisation on every read and write. Scope every join and linked ID. Proposed full calculation requires inventory, sales and purchasing visibility. Derived totals can leak hidden inputs. Withhold combined results when required evidence is restricted. Existing single-module reports remain usable. Decide dedicated grants and preset mapping before implementation. No implicit catalogue, cost or Finance access.
- Keep minimum edits under inventory.stockControl. Decide who manages targets, supplier defaults, overrides and shared history. Require existing draft preparation authority for conversion. Never grant confirmation through planning. Restrict historic snapshots by current rights.
- Read existing StockMinimum, inventory evidence, SalesOrder/SalesLine and PurchaseOrder/PurchaseLine consistently. Reuse report semantics and native draft validation. Propose additive organisation-scoped policy extensions only for approved inputs. Preserve unset versus explicit zero. No automatic targets, supplier assignment or historical backfill.
- Persist an immutable decision and line evidence on conversion, including actor, time, filters, inputs, source IDs, policy version, proposed and accepted quantities, override reason where applicable, request identity and links to created lines. Link to audit history in the same transaction. Capture policy changes. Avoid storing every page refresh. Decide retention and treatment of cancelled draft lines.
- Proposed internal API operations cover filtered summary/list, evidence detail, policy read/update, preview, convert, history. Define request contracts, pagination, errors and grants after decisions. Use consistent read snapshots or refresh on version mismatch. No public webhook changes, supplier messages or storefront writes.
- Revalidate membership, policy revisions, quantities, overlapping drafts and document constraints server-side. Coordinate concurrent planning conversions on the same organisation/location/SKU in stable order. Verify the concurrency design against ordinary PO edits and stock writers too. Re-read or retry transaction conflicts. Distinct buyers with stale previews must see the conflict even with different request IDs. Existing manual Purchasing stays available.
- Bind retries to organisation, action and payload. Identical authorised replay returns original draft links. Reject changed payload reuse. After a timeout recover the previous result before retrying. Roll back audit and draft writes together. Validate existing draft service transaction support before selecting a batch strategy.
- Examine query plans on realistic SKU/location volumes. Avoid per-row queries. Validate additive migrations, indexes, constraints, runtime grants, backup/restore, schema readiness and mixed-version compatibility. Disable new entry points on rollback and preserve created drafts and evidence. Review M8 table counts as historical rehearsal facts.

## Exclusions

No supplier lead times, expected delivery schedules, future stock projections, order-by dates, forecasting, automatic ordering or transfers, manufacturing or advanced MRP. Preserve inventory, approval and accounting rules. No extra features such as simulations, postponement, alerts, new exports, supplier messaging, automatic order changes, packaging conversions or additional charts. Existing reports and exports continue unchanged. Any expansion requires a separate owner decision.

## Implementation sequence after approval

| Stage | Dependency and exit evidence |
|---|---|
| 0 · Decisions | Owner resolves rules below. Freeze examples, permissions, exclusions and acceptance scenarios. Implementation authorised. Resolve outstanding rules before dependent work. |
| 1 · Read model | Reconcile synthetic source quantities against M6 and independent calculations. Verify tenant and restricted-role boundaries. |
| 2 · Policies | Add only approved schema and controls. Verify migrations against populated and empty databases, policy history and unset behaviour. |
| 3 · Workspace | Deliver all five tabs, including the worksheet, filters, evidence and three charts. Verify mobile, keyboard, permission and source parity before enabling writes. |
| 4 · Purchasing handoff | Reuse native drafts, transaction safety, retries and immutable history. Prove concurrent buyers and failed submissions cannot silently duplicate a conversion. |
| 5 · Acceptance | Run focused regression, owner walkthrough, documentation and deployment review. Record exact revisions and remaining gaps. |

## Verification and release record

**Stage 1 partial verification · 7 December 2026.** Local Node 24, uncommitted implementation on planning baseline `09aad72`. After decisions 1A and 2A, seven synthetic tests passed with `node --test tests/replenishment.test.ts`. Focused strict TypeScript checking passed. These checks cover arithmetic and source line separation only. Database scoping, authorisation, integration, UI, regression, owner acceptance and release checks remain pending. Use isolated synthetic organisations. Record commit, environment, commands, actual results, screenshots and gaps here separately for automated and owner checks.

Test all four policy selections, independent policies for the same SKU at two locations, immediate shortage despite incoming coverage, and partial, full and excess draft coverage. Automate arithmetic boundaries, equality, unset and zero, no stock, held stock, unallocated demand, partial receipt/shipment, cancellation, reversal, changed policy, archived records, draft cancellation, organisation currency and invalid prices. Test cross-tenant IDs, custom grants, revocation, hidden aggregate leakage, audit rollback, duplicate clicks, lost responses, concurrent buyers and ordinary PO changes. Run both type checks, web build, relevant API, PostgreSQL and Playwright suites. Reconcile all three charts, detail and filters. Check unaffected M6 reports, Sales allocation, PO confirmation, counts, valuation and Finance balances.

For owner testing start isolated services and supply actual URLs, ports, accounts and fixture instructions. Proposed walkthrough, to be revised against approved rules:

1. Open Main as a buyer. Reconcile the example row and chart to source lines. Switch warehouse and return with filters preserved.
2. Compare existing incoming and an overlapping draft. Change the proposed quantity and inspect the preview. Verify no stock or cash change.
3. Create drafts, retry and follow links. Verify one intended result, original decision evidence and unchanged confirmation authority.
4. Change supply in another session. Verify stale review recovery. Confirm and partially receive through Purchasing. Verify only posted receipts affect stock and the remainder is explained.
5. Repeat restricted viewing and denied direct requests. Check mobile actions and long references. Record owner acceptance separately.

Before shipping, synchronise README, roadmap opening and table, M3/M6 guides, permissions, database workflow rows, API/setup/deployment and test instructions, relevant architecture and standards material, limitations, change notes and walkthrough. Capture current screens from the application. Preserve dated evidence and link superseding decisions. Check links, terminology and milestone status. Follow separate authorisations for planning commit/push, implementation, delivery and merge. Verify merged GitHub revision. M8 production requirements remain independent.

## Owner decisions still open

Feature selection is settled. Resolve these details with the owner before the affected implementation stages.

1. How should missing settings, activation, zero and invalid target combinations be handled? If a fixed batch leaves demand uncovered, suggest one batch or enough batches to cover it?
2. If drafts clear the reorder level but leave a gap to target, what quantity should the worksheet prefill? Confirm supplier rounding and review details.
3. What protects another warehouse's own demand and stock when displaying alternatives?
4. At what scope do supplier preferences and constraints apply? How should minimums, multiples, rounding, exceptions and buyer overrides interact?
5. Decide price entry, required references, handling groups above 50 lines and incomplete estimates.
6. Agree permissions, history detail and retention, override reasons, chart definitions and worked acceptance examples. Preserve existing confirmation authority.
