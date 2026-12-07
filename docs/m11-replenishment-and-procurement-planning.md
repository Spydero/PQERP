# M11 · Replenishment and procurement planning

## Decision record

**7 December 2026 · Initial decision.** The owner approved the direction and a separate Replenishment section. The initial proposal explored a wider range of options.

**7 December 2026 · Scope approved.** The owner selected only the nine capabilities and three charts below, with five tabs and quantity-based planning. This decision supersedes broader design suggestions. Vendor examples are research only. The owner will decide business rules. Technical details and acceptance scenarios remain proposals. Implementation requires separate authorisation. Nothing has shipped or been tested for M11. [Roadmap](plan.md) · [M8 release hold](m8-acceptance.md).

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

## Worked decision for discussion

Illustrative quantities only. Main has 30 on hand, 5 held and 15 reserved, leaving 10 available. Confirmed sales still require 23 units including the same 15 reserved. Only 8 are additional unreserved demand. All 8 could fit today, subject to explicit allocation. A confirmed PO has 20 outstanding. Assume the buyer wants 50 free after demand and counts all confirmed incoming.

| Step | Units remaining |
|---|---:|
| Available today | 10 |
| Allow for 8 additional units | 2 |
| Include 20 outstanding | 22 |
| Add an illustrative requirement of 28 | 50 |

Under this illustration a draft for 28 changes neither today's 10 available nor confirmed incoming. If 12 units could safely move from another warehouse, a reviewed alternative could be 12 transferred and 16 purchased. Never subtract a hypothetical transfer silently. If the buyer counts no incoming, the gap becomes 48. If the rule only triggers below a separate floor, the same facts might produce no proposal. Show the trigger and the sizing calculation separately.

Candidate arithmetic, subject to approval. Derive remaining confirmed demand from ordered less shipped and cancelled, then remove still-reserved units once. Distinguish unreserved demand from shortage after free stock. Derive outstanding confirmed supply from ordered less received and cancelled. For an eligible row compare target with available less eligible unreserved demand plus eligible supply. Floor the proposed purchase at zero before any approved order constraints. Show any uncovered quantity. Flag inconsistent evidence. Never silently replace inaccessible inputs with zero. Evaluate demand-only cases even when no floor exists if approved.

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
| 0 · Decisions | Owner resolves rules below. Freeze examples, permissions, exclusions and acceptance scenarios. Obtain separate implementation authority. |
| 1 · Read model | Reconcile synthetic source quantities against M6 and independent calculations. Verify tenant and restricted-role boundaries. |
| 2 · Policies | Add only approved schema and controls. Verify migrations against populated and empty databases, policy history and unset behaviour. |
| 3 · Workspace | Deliver all five tabs, including the worksheet, filters, evidence and three charts. Verify mobile, keyboard, permission and source parity before enabling writes. |
| 4 · Purchasing handoff | Reuse native drafts, transaction safety, retries and immutable history. Prove concurrent buyers and failed submissions cannot silently duplicate a conversion. |
| 5 · Acceptance | Run focused regression, owner walkthrough, documentation and deployment review. Record exact revisions and remaining gaps. |

## Verification and release record

**Pending.** No M11 application revision, automated results, manual acceptance or release approval exists. Use isolated synthetic organisations. Record commit, environment, commands, actual results, screenshots and gaps here separately for automated and owner checks.

Automate arithmetic boundaries, equality, unset and zero, no stock, held stock, unallocated demand, partial receipt/shipment, cancellation, reversal, changed policy, archived records, draft cancellation, organisation currency and invalid prices. Test cross-tenant IDs, custom grants, revocation, hidden aggregate leakage, audit rollback, duplicate clicks, lost responses, concurrent buyers and ordinary PO changes. Run both type checks, web build, relevant API, PostgreSQL and Playwright suites. Reconcile all three charts, detail and filters. Check unaffected M6 reports, Sales allocation, PO confirmation, counts, valuation and Finance balances.

For owner testing start isolated services and supply actual URLs, ports, accounts and fixture instructions. Proposed walkthrough, to be revised against approved rules:

1. Open Main as a buyer. Reconcile the example row and chart to source lines. Switch warehouse and return with filters preserved.
2. Compare existing incoming and an overlapping draft. Change the proposed quantity and inspect the preview. Verify no stock or cash change.
3. Create drafts, retry and follow links. Verify one intended result, original decision evidence and unchanged confirmation authority.
4. Change supply in another session. Verify stale review recovery. Confirm and partially receive through Purchasing. Verify only posted receipts affect stock and the remainder is explained.
5. Repeat restricted viewing and denied direct requests. Check mobile actions and long references. Record owner acceptance separately.

Before shipping, synchronise README, roadmap opening and table, M3/M6 guides, permissions, database workflow rows, API/setup/deployment and test instructions, relevant architecture and standards material, limitations, change notes and walkthrough. Capture current screens from the application. Preserve dated evidence and link superseding decisions. Check links, terminology and milestone status. Follow separate authorisations for planning commit/push, implementation, delivery and merge. Verify merged GitHub revision. M8 production requirements remain independent.

## Owner decisions still open

Feature selection is settled. Resolve these details with the owner before coding.

1. Define the trigger separately from the quantity to buy. How do the existing minimum, reorder level and target interact at equality, zero or unset values?
2. Which demand and outstanding supply count? How should unallocated demand and overlapping open purchase drafts affect suggestions and repeat submissions?
3. What protects another warehouse's own demand and stock when displaying alternatives?
4. At what scope do supplier preferences and constraints apply? How should minimums, multiples, rounding, exceptions and buyer overrides interact?
5. Decide price entry, required references, handling groups above 50 lines and incomplete estimates.
6. Agree permissions, history detail and retention, override reasons, chart definitions and worked acceptance examples. Preserve existing confirmation authority.
