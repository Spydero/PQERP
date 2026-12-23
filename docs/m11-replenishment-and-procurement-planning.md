# M11 · Replenishment and procurement planning

[Current owner decisions and rationale](#approved-buying-rules) · [Owner walkthrough](#owner-walkthrough) · [Verification](#verification-and-release-record)

**Current status · 18 December 2026.** Both [replenishment review findings](review/2026-12-16-replenishment.md) are fixed and verified locally on `a199b17`.

**7 December 2026.** Implementation `1a6a881` was pushed and verified on `codex/m11`. The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge at tested revision `c3f9aaf`. See the verification record for outstanding checks. See [changes](m11-changes.md) and [fixes](m11-fixes.md). Earlier entries below retain the decisions at their respective stages.

The [23 December MVC audit](mvc-audit.md#acceptance-record) covers the five Replenishment endpoints, the [planning access rules](../apps/api/src/modules/replenishment/models/access.ts) and the history query. Buying rules and permissions remain unchanged.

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
| Fixed quantity | When below the configured reorder level, suggest the configured quantity. Suggest one batch and show any remaining uncovered demand. |
| Demand only | Suggest only the uncovered confirmed requirement, equal to the positive deficit in planning balance. No buffer target. |
| Disabled | Generate no buying suggestion for this pair. Existing operational reports remain available. |

The default describes the standard choice. Every pair starts disabled until explicitly enabled. Keep the existing M6 minimum and its warning independent. All policies share the same evidence, permissions and Purchasing handoff.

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

### Implementation decisions · 7 December 2026

The owner chose disabled initial settings to keep activation explicit. For fixed quantity, show the shortage left after one batch. For reorder to target, prefill the remaining gap even if existing drafts would clear the trigger. A zero gap stays zero before buyer review. For positive gaps, apply the supplier minimum first and round up to the next valid multiple. A buyer departing from either constraint must record a reason.

The owner accepted the recommended supplier scope. Store the preference per SKU and destination. Share constraints for a supplier and SKU across the organisation's warehouses. Show other active warehouses' available stock and unreserved demand. Leave transferable surplus to buyer judgement.

Buyers enter prices and references. Reduce groups exceeding 50 lines manually. Create every reviewed group together or none. The owner selected existing source and action permissions as detailed in the [permissions guide](permissions.md).

Implementation choices for review include allowing zero thresholds and equal target and trigger, rejecting targets below trigger, a positive fixed batch, and unconstrained defaults of zero minimum and multiple one. One worksheet selects a pair once. A different supplier can be used in a later reviewed submission. Worksheet entries are temporary browser state. Save a purchase draft to persist the decision.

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

Baseline GitHub main `82d44ea`. [M6](m6-dashboards-and-analysis.md) reports current shortages. [Report implementation](../apps/api/src/modules/reports/models/inventory.ts) and [UI](../apps/web/src/views/reports/Reports.tsx) distinguish Below minimum, Needs stock and Incoming stock. A floor is optional per organisation, warehouse and SKU. Equality clears the current warning. Available equals on hand less held and reserved. Incoming remains separate. [M3](m3-purchasing-and-sales.md) owns purchasing, explicit allocation, shipments and returns. [Purchasing implementation](../apps/api/src/modules/purchasing/models/orders.ts) and [schema](../apps/api/prisma/schema.prisma) already distinguish draft, confirmation and outstanding quantities. PO lines have quantities and prices but no promised arrival schedule. A quantity comparison alone cannot promise a delivery date.

Preserve all these definitions, count and arrival reviews, immediate transfer rules, explicit sales allocation, commerce draft and replay rules, M9 delegated grants, M10 restricted selectors and all Finance approvals. No new stock ledger, external order transmission, payment, reservation, receipt, tax, COGS, valuation or signed-close effect from planning. Existing PO confirmation, receipt and downstream evidence continue unchanged.

## Workspace presentation

Use the existing workspace shell, organisation selector, source links and back navigation. Filter by warehouse and SKU. Show the calculation time. Keep missing inputs distinct from zero. Present one row per SKU and destination with units, availability, demand, incoming, related open drafts, applicable policy and explanation. Keep unallocated sales demand distinct from a physical shortage.

### Approved charts

1. **Warehouse stock health.** Compare counts of SKU/warehouse pairs by condition. Link to matching rows. Avoid stacking overlapping counts.
2. **Product supply and demand breakdown.** Explain one location and SKU in base units. Show current available stock, eligible demand, outstanding supply, policy gap and order adjustments. No timeline or future availability promise.
3. **Estimated procurement expenditure by supplier.** Use reviewed quantities and entered prices in organisation currency. Identify incomplete totals. No assumed valuation price or financial posting.

Keep filters, permissions and calculation time consistent with source rows. Provide text equivalents and keyboard access. Avoid colour-only status. Stack filters on mobile and expand evidence vertically. Check 320, 390 and desktop widths, long identifiers, zoom, touch spacing, contained scrolling, empty, loading, denied, stale, error and retry states.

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
4. Recheck evidence before creating drafts. Show changes and request renewed review where material. Each submission is atomic. Correct failed selections and retry. After uncertain delivery, check History before submitting a changed request.
5. Reopen the linked drafts in Purchasing. Existing approvers decide confirmation independently. Subsequent cancellation, confirmation and partial delivery update current planning on refresh. Keep the original decision intact.

## Permissions, data and technical design

See [permissions](permissions.md), [database workflows](database-workflows.md#m11-replenishment) and [deployment grants](../README.md#m11-replenishment). The Express routes use the existing authenticated organisation context. Under `/api/inventory/reports/replenishment`, GET returns active pairs, supplier choices and snapshot time. GET `/history` returns recorded events. PUT `/policy` changes a revisioned policy. PUT `/supplier` changes preferences or constraints. POST `/drafts` validates evidence versions and creates native drafts with retry protection. No public connector changes.

History retains submitted source and buyer evidence. Unsaved previews and display filters are transient. Refresh after external changes. Remove stale selections and review again. An unchanged retry in the same worksheet reuses its request ID. Reloading the page loses unsaved inputs. Check History after uncertain submission before starting again.

## Exclusions

No supplier lead times, expected delivery schedules, future stock projections, order-by dates, forecasting, automatic ordering or transfers, manufacturing or advanced MRP. Preserve inventory, approval and accounting rules. No extra features such as simulations, postponement, alerts, new exports, supplier messaging, automatic order changes, packaging conversions or additional charts. Existing reports and exports continue unchanged. Any expansion requires a separate owner decision.

## Original implementation sequence

| Stage | Dependency and exit evidence |
|---|---|
| 0 · Decisions | Owner resolves rules below. Freeze examples, permissions, exclusions and acceptance scenarios. Implementation authorised. Resolve outstanding rules before dependent work. |
| 1 · Read model | Reconcile synthetic source quantities against M6 and independent calculations. Verify tenant and restricted-role boundaries. |
| 2 · Policies | Add only approved schema and controls. Verify migrations against populated and empty databases, policy history and unset behaviour. |
| 3 · Workspace | Deliver all five tabs, including the worksheet, filters, evidence and three charts. Verify mobile, keyboard, permission and source parity before enabling writes. |
| 4 · Purchasing handoff | Reuse native drafts, transaction safety, retries and immutable history. Prove concurrent buyers and failed submissions cannot silently duplicate a conversion. |
| 5 · Acceptance | Run focused regression, owner walkthrough, documentation and deployment review. Record exact revisions and remaining gaps. |

## Verification and release record

**18 December 2026 · Local follow-up on `a199b17`.** On `5c2c549`, the count shortage and both invalid supplier edits independently returned HTTP 500. Tested the fixes on macOS with Node 24.22.2, PostgreSQL 18.6, fresh migrations, synthetic data, the restricted API login and a production web build.

- Ran the count, supplier forms and organisation isolation tests separately. With six on hand and seven reserved, the report retained the unrelated SKU. A separate Chromium check showed −1 available, one required and one prefilled in Procurement. Confirmed incoming supply can cover the planning gap while the immediate shortage remains visible.
- Both supplier forms returned 404 for missing or foreign suppliers and SKUs. Checked unchanged settings and history after rejection, authorised saves, retries, stale conflicts, preference clearing and access restrictions.
- Production build and TypeScript checks passed. The full run passed 36 Node unit and database cases, 84 pytest API cases and 30 Chromium cases. Focused reruns are excluded from those counts.
- No deployment or live data testing. The earlier manual walkthrough gaps and M8 production hold below still apply.

**7 December 2026 · Owner merge approval.** The owner authorised merging tested revision `c3f9aaf` through [PR #7](https://github.com/Spydero/PQERP/pull/7). The subsequent documentation update records this decision. This status supersedes earlier pending merge notes below.

- Local verification covered 79 Python API cases, 30 Chromium cases, 13 calculation cases, both TypeScript projects and the production web build. The merge review also applied migrations to a fresh isolated PostgreSQL database and passed all 22 integration cases. Application code was unchanged after the browser and build checks.
- Owner evidence covers the two-warehouse Table workflow, partial receipts and outstanding delivery visibility. Separate manual confirmation of the MUG override, overlap, history and mobile walkthrough remains unrecorded. Automated coverage is recorded separately.
- Production remains on hold under M8. Verify deployment grants, populated upgrades and restore, scale and mixed-version rollout before live use.

### Earlier verification notes

The implementation tested in stages below was committed as `1a6a881` and verified on GitHub. The final browser rerun supersedes earlier regression gaps. Owner acceptance remains pending.

**Stage 1 partial verification · 7 December 2026.** Local Node 24, uncommitted implementation on planning baseline `09aad72`. After decisions 1A and 2A, seven synthetic tests passed with `node --test tests/replenishment.test.ts`. Focused strict TypeScript checking passed. These checks cover arithmetic and source line separation only. Database scoping, authorisation, integration, UI, regression, owner acceptance and release checks remain pending. Use isolated synthetic organisations. Record commit, environment, commands, actual results, screenshots and gaps here separately for automated and owner checks.

Test all four policy selections, independent policies for the same SKU at two locations, immediate shortage despite incoming coverage, and partial, full and excess draft coverage.

### Local implementation verification · 7 December 2026

Tested the uncommitted implementation based on `e9b1d71`, Node 24.22.2, isolated socket-only PostgreSQL, synthetic organisations and Chromium against the production Next.js build. No production credentials or existing development data were used.

| Check | Result |
|---|---|
| `node --test tests/replenishment.test.ts` | 13 passed, including negative balances, equality, draft gaps, immediate shortages and rounding |
| `npx tsx --test tests/replenishment.integration.ts tests/reports.integration.ts tests/posting.integration.ts` | 15 passed, including tenant boundaries, simultaneous submissions, replay, stale policies, atomic rollback and 50 versus 51 lines |
| `npm run check` and `npm run build` | Both TypeScript projects and production build passed |
| `npx playwright test` with isolated PQERP_TEST_URL | All 30 passed, including native draft creation, restricted direct requests and revocation |
| Migration and visual checks | Both additive migrations applied. Prisma comparison reported only pre-existing StockMinimum foreign-key delete action differences. No M6 schema change. Captured and inspected [current walkthrough](../screenshots/README.md#m11-replenishment), including 320, 390 and 1280 pixel widths. |

The initial browser locator did not match a labelled select. Using its accessible combobox role resolved the test. Mobile filter layout and reference spacing were adjusted before the final capture.

**7 December · Wording follow-up.** Cards, chart bars and the Planning filter share “Below minimum stock” and “Items requiring replenishment”. The latter counts requirements before draft coverage. No threshold or calculation changed. The production build, type checks and both focused browser cases passed after this edit. The full suite result above predates the wording change.

**7 December · SKU selection.** Overview, Planning and Policies share one selected SKU ID. Typing narrows suggestions from the existing organisation-scoped inventory selector. Case-insensitive matches rank exact codes, prefixes, other code matches and product names in that order. Click or press Enter to apply. Escape dismisses suggestions. All SKUs clears the selection. Warehouse comparisons still show the same item elsewhere. The worksheet keeps its own selected lines. No catalogue grant or new API is needed. [Selector screenshot](../screenshots/86-sku-picker.png).

**7 December · Owner requested Awaiting delivery.** The fourth Overview card and warehouse bars count each SKU and warehouse once when confirmed incoming is positive, independent of buying policy. Select the count or use the Planning filter to see quantities and source orders. A partially received order remains visible until all remaining units are received or cancelled. Drafts are excluded. No buying calculation or posting rule changed. Type checks, production build and both focused Chromium cases passed. The updated walkthrough checks draft exclusion, confirmation, partial receipt, drill-down and final clearance. The full regression result above predates this addition.

### Owner walkthrough

Use the isolated synthetic two-warehouse fixture supplied in chat. Keep PostgreSQL, API and web running. Credentials are intentionally excluded from source control.

1. In Replenishment → Planning select Main. BOOK is disabled. CHAIR has demand only and needs four. PEN needs twenty, suggests one batch of twelve and shows eight still uncovered.
2. Expand MUG. Main has ten available. East shows thirty available for the buyer to assess. The target is fifty. OPEN-15 covers fifteen of the forty required. The remaining gap is twenty-five even though that draft would clear the trigger.
3. Add MUG to Procurement. Riverbend's minimum of 31 and multiple of six give 36. Enter 100 per unit and a fresh reference. The estimate is INR 3,600. Try 25 and verify the reason requirement. Restore 36, acknowledge the overlap and create drafts.
4. Open the resulting Purchasing draft. Leave it unconfirmed. Refresh Planning. Main still has ten available, no confirmed incoming and 51 in drafts, eleven above the original requirement. Inspect History for the original evidence and draft link.
5. Check Policies and the supplier chart at mobile width. Record any discrepancies and the exact revision accepted.

**At walkthrough preparation, owner review and merge were pending.** See the current decision above. Recheck deployment grants, populated upgrade and restore, large catalogue performance and mixed-version rollout before live use. The workspace reads all active pairs and history currently returns all planning events. No production load, live provider or full external integration exercise was performed. The historical standards guide remains scoped through M6. M8 production approval remains separate.

### 7 December 2026 review update

On the uncommitted M11 worktree based on e9b1d71, both TypeScript checks, 13 replenishment unit tests, 15 selected PostgreSQL integration tests (replenishment, reports and posting) and all 30 local browser tests passed on rerun.

The owner demonstrated partial receipt and confirmed outstanding delivery visibility. Read-only checks in the synthetic review organisation found both table references in conversion history. East had 66 available and 37 incoming. Main had 51 available and 49 incoming. Neither required another order. Main BOOK was disabled, CHAIR required four and PEN suggested twelve with eight uncovered.

Main MUG still had only fifteen in drafts against forty required. Manual confirmation of steps 3–5 above and final owner acceptance remain pending.

### 7 December 2026 UI follow-up

The [five UI findings](other_ui_issues.md) are addressed locally. Overview labels the counting unit. Matching SKU codes and names appear once and the active filter is highlighted. Expandable rows have direction indicators. Disabled planning omits the requirement while enabled zero requirements remain visible. Receipt cancellation has separate spacing. No permission, posting or planning calculation changed.

The production web build, both type checks and three focused browser tests and the full 30-test browser rerun passed against the updated local implementation based on e9b1d71. The [walkthrough](../screenshots/README.md) includes refreshed desktop and narrow browser captures. Physical device testing and owner acceptance remain pending.

Overview keeps the chart instruction visible. The optional **How counts work** section explains warehouse counts, draft coverage and outstanding confirmed deliveries. It starts collapsed.

All 30 browser tests passed again after the overview guidance change on 7 December 2026. Owner acceptance and merge remain pending.

### Python API regression coverage

The [pytest suite](../tests/test_replenishment.py) exercises authenticated HTTP routes with the existing receipt, purchasing and sales fixtures. Follow the [README setup](../README.md) and substitute the isolated server origin in this focused command.

```sh
PQERP_TEST_URL=http://localhost:3010 .local/pytest-env/bin/python -m pytest -q tests/test_replenishment.py
```

| Scenario | Expected evidence |
|---|---|
| Partial delivery, then completion or cancellation (two cases) | Draft coverage becomes confirmed incoming. Only received units enter stock. Cancellation removes outstanding supply. |
| Guided reconciliation | A draft can clear the trigger and leave a gap. Review and override reasons are enforced. History retains the rounded suggestion and decision. Identical retries return the same drafts and changed retries fail. |
| Stale evidence | Reject an outdated policy revision and a worksheet prepared before a policy change. |
| Two warehouse groups | A conflicting reference rolls back both groups and history. Correcting it permits retry. |
| Reader and revocation | Read access alone cannot change policies or create drafts. Removing required views blocks planning and history. |
| Demand and fixed quantity | Count reservations once. One batch leaves the remaining shortage visible. |
| Organisation isolation | Another organisation cannot see the original rows or history, or convert the original selection. |
| Trigger equality | Confirmed supply exactly at the threshold clears buying without increasing available stock. |

These checks supplement browser and transaction tests. They do not establish owner acceptance.

**7 December 2026 verification.** Tested the follow-up on baseline `a788acf` using pytest 9.2.0, the isolated local application on port 31791 and synthetic PostgreSQL data. All nine focused cases passed. The first full run with all nine exposed an order-dependent sales report assertion (78 passed, one failed). After the [test correction](m11-fixes.md), the focused report test and all 79 Python cases passed. No application code changed.
