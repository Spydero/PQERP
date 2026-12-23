# PQERP central project plan

**23 December 2026 · [MVC audit](mvc-audit.md#acceptance-record)** covered Replenishment, Organization access, Finance, Commerce and Reports. The shared HTTP handler now delegates database access to the authorization model. All 168 local checks passed. Hosted CI and review are pending. The production hold continues.

**21 December 2026 · [Local frontend verification](review/findings/2026-12-21-frontend-issues.md#resolution-history)** covers report refresh after a minimum change, recovery from incomplete data and invoice-series validation. All 164 tests passed locally and in [hosted CI](node24-upgrade-log.md#hosted-verification). The M8 production hold continues.

**18 December 2026 · [M11 replenishment and procurement planning](m11-replenishment-and-procurement-planning.md#verification-and-release-record)** adds warehouse policies, supply and demand review, grouped purchase drafts and outstanding delivery tracking. The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge. Planning now shows shortages after counts below reservations. Supplier settings reject missing or out-of-scope references. See the [local checks and remaining manual work](m11-replenishment-and-procurement-planning.md#verification-and-release-record). The M8 production hold continues.

**7 December 2026 · [M10 closed](m10-inventory-and-webhooks.md#acceptance-record).** Inventory viewers can select stock without catalogue access. Invalid signatures are rejected before locking. Combined checks passed and the owner accepted both fixes. The M8 production hold continues.

**6 December 2026 · [M9 investigation and decisions](m9-review.md)** covers API errors, staff history, Finance loading and delegated permissions. **Closed after local verification and [owner acceptance](m9-review.md#owner-acceptance).** The M8 release hold continues.

**Status at 30 November 2026.** M1–M6 are implemented and verified locally. M1–M3 cover stock, purchasing, sales, reservations and returns. M4 adds billing, payments, approvals and cash reconciliation. M5 adds inventory cost, margin and signed valuation closes. M6 adds Operations and Finance reports with source drill-downs and filtered exports. [M3 workflows](m3-purchasing-and-sales.md) · [M4 verification](#m4-finance-verification) · [M5 verification](#m5-implementation-and-verification--29-november-2026) · [M6 verification](#m6-implementation-and-verification--29-november-2026)

**M7 implementation is merged.** Fieldstone WooCommerce passed its local store walkthrough. Shopify has simulator coverage and awaits an installed development-store test. Other storefronts using custom webhooks still need end-to-end verification. [M7 acceptance and handoff](m7-acceptance.md)

**M8 isolated rehearsal complete. Production release on hold.** Fieldstone WooCommerce at Main met the agreed load and recovery targets. The live merchant, cutover, signed opening balances, deployment grants and recovery checks, Finance settings, applicable provider acceptance and owner approval remain outstanding. [M8 acceptance and release decisions](m8-acceptance.md)

**Commerce scope review · 30 November.** The current inbound implementation passed the full local regression. The owner deferred the live Shopify check. Store administrators configure comparison credentials in Connection settings. The local implementation includes scheduled WooCommerce comparisons, operations demand and stock reports, and sales and payment analysis. Discrepancies are reported for review. Store writes and automatic draft corrections are deferred. [Implementation and acceptance plan](m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan)

Workflow and recovery reference: [Database workflow and checkpoints](#database-workflow-and-checkpoints).

## 1. Product direction

Build a unified ERP around a business workflow that starts with a product and ends with a report the operator can trace back to the underlying records.

**Working reference business** — A small online retailer with two warehouses. Use the scenario to test whether the design works. Confirm the actual first audience during discovery.

**Target workflow** — Set up an organization → define products and SKUs → purchase or receive stock → transfer, count, and fulfill → record bills, invoices, and payments → review stock, costs, cash, and exceptions → connect e-commerce channels.

## 2. Product scope

| Area | Planned capabilities | First milestone |
|---|---|---|
| Organization and access | Organization membership, sign-in, roles, permission checks, settings | M1 |
| Catalog | Products, variants, SKUs, base units, categories, identifiers, archiving, unit conversions, kits and bundles | M1, expanded in M3 |
| Inventory and warehousing | Stock by warehouse, opening balances, receipts, issues, transfers, counts, reasoned adjustments, stock history, and reversals. Reservations in M3. Evaluate bins, lots, serial numbers, expiry, and in-transit stock with operators. | M1–M3 |
| Audit history | Actor, timestamp, action, affected record, reason where required, and linked source or reversal. Filter and navigate back to the affected record. | M1, expanded with each module |
| Purchasing and sales | Suppliers and customers, purchase and sales orders, partial receiving and fulfillment, cancellations, returns, bills and invoices | M3–M4 |
| Inventory valuation | Receipt unit costs, FIFO, moving weighted average, cost of goods sold, inventory value as of a date, and side-by-side comparison | Receipt and movement inputs in M1–M3, bill and credit evidence in M4, calculations in M5 |
| Cash flow | Cash and bank accounts, incoming and outgoing payments, expenses, refunds, transfers, outstanding balances, and operating cash views | M4 |
| Analysis and reporting | Searchable transaction reports, stock and cash trends, low stock, orders shipped complete on first dispatch, valuation, and gross margin where source data supports it. Date and warehouse filters where applicable. | Basic reports in M1, dashboards in M6 |
| Integrations | Per-organization webhook connections, external SKU mapping, verified event intake, delivery status, retry and reconciliation. Start with one Shopify workflow. Add outbound subscriptions when there is a use case. | M7 |

## 3. Roadmap and acceptance criteria

| Milestone | Build in this order | Acceptance criteria |
|---|---|---|
| **M0 · Discovery and specification** | Confirm first audience and pilot workflow. Compare reference apps. Define terms, roles, transaction states, and posting rules. Write the M1 scenarios. | A walkthrough covers setup, first receipt, stock history, and expected results from a fresh organization. M1 decisions are recorded, and each remaining question has a milestone where it must be resolved. |
| **M1 · First inventory workflow** | Set up web, API, migrations, and authentication. Create an organization and warehouse, create a product and SKU with a base unit, post a receipt, then show on-hand stock, movement history, and audit history. Capture receipt cost and currency. Add direct stock issues after the receipt slice. Incomplete stock responses offer retry. [Local checks](review/findings/2026-12-21-frontend-issues.md#resolution-history) | A user can complete the workflow through the UI against PostgreSQL. The balance matches the posted movements. A repeated submission creates one effect, and a user in another organization cannot access the records. |
| **M2 · Warehouse control** | Second warehouse, immediate transfers, warehouse lifecycle, delegated staffing, opening balances, corrections, physical counts and adjustments delivered locally. | Transfers change both warehouse balances atomically and preserve total units. An adjustment records its reason. A reversal preserves the original record. Concurrent issues cannot spend the same available stock. |
| **M3 · Purchasing and sales** | Suppliers, purchase orders, partial receipts and cancellation of outstanding quantities are verified locally. Customer setup, sales orders, reservations, partial shipments, cancellation and shipment reversal are implemented locally. Customer and supplier returns link to posted fulfillment lines. Each warehouse tracks uninspected customer goods in Returns Hold. Add unit conversions and the first bundle behavior when the workflows require them. Order lists report incomplete data and offer retry. Sales labels cached orders after a failed refresh. [Local checks](review/findings/2026-12-21-frontend-issues.md#resolution-history) | A partial order shows what remains open. Shipping releases the associated reservation and posts the issue once. Returns link to their original transactions. If the pilot includes bundles, stock effects are traceable to individual components. See the [M3 acceptance scenarios](m3-purchasing-and-sales.md). |
| **M4 · Billing, payments, and cash flow** | Delivered locally under the [approved Finance plan](m4-finance.md). Prepare native invoices at dispatch, match supplier bills to receipts, and link credits, payments, expenses, refunds and transfers to operational cash reporting. Named roles, independent payment approval and evidence matching are available locally. See the [controls map](#finance-controls-milestone-map). Billing validates invoice series. Failed document refreshes no longer confirm empty balances or reconciliation counts. [Local checks](review/findings/2026-12-21-frontend-issues.md#resolution-history) | An unpaid invoice shows an outstanding balance. Recording a later payment changes cash on the payment date and reduces the outstanding amount. Refunds and transfers reconcile without double-counting external inflows or outflows. Split bill and credit allocations pass the [M4 handoff checks](m4-finance.md#m4-evidence-for-m5-valuation-and-margin). |
| **M5 · Inventory valuation and margin** | Compare FIFO with moving weighted average using the same movements and dated M4 bill and credit allocations. Follow the [M5 valuation plan](m5-inventory-valuation.md) for purchased goods, with one organisation-wide cost pool per SKU and stock currency. Shipped management views of cost, COGS and margin, signed valuation close and source-level reconciliation. Finance signs off the official policy separately. | A worked scenario with two different receipt costs reproduces both expected results. Transfers, partial issues, returns, and reversals reconcile. Trace late cost differences to inventory, COGS and losses. Recognise closed-period differences in the next open valuation period. The comparison identifies the method, effective cutoff and information available at report time. |
| **[M6 · Dashboards and analysis](m6-dashboards-and-analysis.md)** | Operations and Finance reports are implemented and verified. They cover warehouse stock and shortages, first dispatch, cash, reconciliation, outstanding balances and valuation. Charts, filters, source rows and exports use the corresponding report permissions. [M6 verification results](#m6-implementation-and-verification--29-november-2026). Below minimum refreshes after a save even during navigation. [Local checks](review/findings/2026-12-21-frontend-issues.md#resolution-history) | Users can trace a KPI or chart total to its underlying transactions. Each drill-down preserves its applicable date, warehouse and permission scope. One order shipped complete and one split order give 1 of 2 complete. |
| **[M7 · E-commerce integrations](m7-commerce-order-intake.md)** | Import order creation through a documented PQERP webhook contract or the Shopify connector into a native draft Sales order. Match catalog SKUs, apply the connected warehouse and retain overrides for exceptions. PQERP owns reservations and physical stock. | Webhook delivery, API recovery and operator replay converge on one draft. A permitted user confirms it through Sales. Admins test and save read access in the store connection. Operators can compare observed WooCommerce orders and stock and drill into demand and payment evidence. API startup checks the configured workspace schema. Local WooCommerce verification passed. Live Shopify and other custom-webhook platforms await end-to-end verification. See the [cutover and recovery acceptance record](m7-acceptance.md). |
| **[M8 · Pilot and release](m8-pilot-and-release.md)** | Fieldstone WooCommerce rehearsal complete. All 95 load orders reached Sales within 1.020 seconds. Restore and replay reconciled in 36.324 seconds. The live pilot still requires a merchant, verified deployment and operator handover. [Rehearsal results and release decisions](m8-acceptance.md). | The pilot owner signs off reconciled opening and closing figures, tested access, timed recovery, connector recovery and support cover against agreed targets. |
| **[M9 · Review findings](m9-review.md)** | Closed on 6 December. [Acceptance and follow-ups](m9-review.md#owner-acceptance). | All 18 focused tests and both type checks passed. The owner verified staff history, delegated returns and Finance. Protected approvals remain unchanged. |
| **[M10 · Inventory visibility and webhook locking](m10-inventory-and-webhooks.md)** | Closed on 7 December 2026. [Owner acceptance and verification](m10-inventory-and-webhooks.md#owner-acceptance). | Entitled staff can select stock without extra catalogue grants. Invalid deliveries finish while the connection is locked. Valid writes honour current credentials and serialise safely. |
| **[M11 · Replenishment and procurement planning](m11-replenishment-and-procurement-planning.md#approved-buying-rules)** | Scope approved. Overview, Planning, Procurement, Policies and History cover quantity recommendations, warehouse alternatives, supplier preferences, order constraints and grouped Purchasing drafts. | Owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge. [Checks and open release work](m11-replenishment-and-procurement-planning.md#verification-and-release-record). Count shortages and supplier reference errors fixed and verified locally on 18 December. |
| **[MVC architecture review](mvc-audit.md)** | Separate routes, controllers, authorization and transactional models across business modules. Preserve permissions, timeouts and transaction behaviour. | [Local verification](mvc-audit.md#acceptance-record) passed. Hosted CI and review pending. |

### Finance controls milestone map

M4 owns payment approval and reconciliation. The organisation module owns staff roles. These handoffs guide acceptance in the consuming milestones.

| Milestone | Ownership and acceptance |
|---|---|
| M0–M2 · Foundations | Reuse organisation membership, current grants, actor history and retry controls. M2 warehouse transfers move SKU quantities. A Finance transfer moves currency and produces zero stock movements. |
| M3 · Purchasing and sales | Keep document links and physical posting with fulfillment and returns. Finance approval of a supplier payment or refund must produce zero receipts, shipments or returns. Existing post-count delivery approval stays with M3. |
| M4 · Finance | Own the transfer preview, approval policy, postings, statement matches and exception review. Follow the [Finance control sequence](m4-finance.md#planned-finance-controls). Prove that posting once and reconciling later produce exactly two transfer legs in total. |
| M5 · Valuation | Consume dated movements and posted bill and credit evidence. Run the ₹1,040 net billed cost case before and after payment approval and reconciliation. Both runs must yield the same cost inputs and on-hand units. M5 valuation can proceed from the delivered M4 evidence. |
| M6 · Dashboards | Use posted M4 entries by effective payment date for cash totals. Show outstanding reconciliation work separately and link to M4. Matching a transfer on a later day must preserve both days’ cash totals. |
| M7 · Integrations | Own mapping, external identifiers and delivery retries. If a future Shopify workflow includes payments, route them through M4 permissions, review policy and posting. Replaying an event or matching an existing receipt must count the payment once. Bank feeds require a separate scope decision. |
| M8 · Pilot and release | Fieldstone used staffed independent approval. The restored transfer retained its review and cash match. The live merchant still needs to select the approval mode and name reviewers. [M8 acceptance](m8-acceptance.md). |

### M1 closeout and M2 handoff

| Stage | Delivered or still open |
|---|---|
| M0 discovery | Recorded the small-retailer workflow, compared reference products, and defined the first posting rules, permissions and acceptance scenarios. Confirm the first pilot's actual operations before live use. |
| M1 setup and catalog | Account registration and sign-in, organization setup with a first warehouse, Owner and Operator access, product and SKU creation, and one base unit per SKU. |
| M1 stock | Draft, review and post receipts and direct issues. See on-hand stock by SKU and warehouse through an effective-date cutoff. Open each signed movement to see the source document and its audit history. A direct issue removes stock for a recorded reason and creates no sale, bill, payment or revenue. |
| M1 stock protection | A successful retry of the same draft revision returns its original posting. Stock posting and its audit event commit together. Concurrent postings for the same stock key serialize. An issue that would cause a historical shortage stays in draft. |
| M1 local operations | Verified the receipt and issue workflows, migrated existing receipt movements, and configured the local API with a restricted PostgreSQL login. The application can read and append audit events. Migration ownership uses separate credentials. Pilot verification and production deployment evidence remain open. |

#### Standards applied in M1

| Reference | How PQERP uses it |
|---|---|
| NIST SP 800-53 Rev. 5, AC-5 and AC-6 | Define who may prepare and post. Current organization membership and role are checked on posting and replay. M1's routine self-posting policy is a PQERP decision. [NIST control catalog](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) |
| NIST SP 800-53 Rev. 5, AU-3, AU-8 and AU-9 | Record the actor, action, source, material edits and server time. Protect business audit events from modification or deletion by the runtime database role. [NIST control catalog](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) |
| GS1 EPCIS 2.0, section 7.4.1 | Keep the local date goods moved separate from the server posting time. Partner event exchange requires a separate EPCIS mapping and conformance check. [GS1 EPCIS standard](https://ref.gs1.org/standards/epcis/2.0.1/) |
| IETF RFC 9110, section 9.2.2 | Define retry behavior explicitly for the posting operation. An authorized retry of the same saved revision returns the original result and produces one stock effect. [HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) |

These are scoped engineering controls and design references. The [standards guide](../output/pdf/pqerp-inventory-standards.pdf) records the separate conditions for statutory and accounting use.

#### M2 implementation · Second warehouse and immediate transfers

Owners and Admins create additional warehouses under **Warehouses**. Owners, Admins and Operators can save, edit, review, and post single-SKU drafts under **Transfers**. From **Inventory**, select either signed movement to reopen the transfer and its audit history. See the M2 decisions and test run log below.

| Acceptance case | Expected result |
|---|---|
| Transfer 3 of 7 mugs from Main to Showroom | A saved draft leaves Main at 7 and Showroom at 0. Posting leaves Main at 4 and Showroom at 3. Total remains 7. Both signed rows open the same transfer. |
| Retry, interrupted write or conflicting posts | A retry creates one pair of movements. A failed transaction leaves both balances as they were. Concurrent issues and transfers against the same source cannot spend the same stock. Concurrent transfers in opposite directions must use a consistent lock order. |
| Invalid locations, quantities or dates | Refuse identical source and destination warehouses, cross-organization records, invalid quantities and future dates. A transfer that would make a source closing balance negative remains a draft. Report the first failing date. |

#### Delegated Operator access

**Implemented locally · 28 Nov 2026.** Keep the three existing roles. Use SAP Business One’s direct user setup as the onboarding reference. PQERP delegates routine staffing and reserves Admin appointments for Owners. PQERP grants the following rights within each organization. The [vendor comparison](#staff-administration-research) records the alternatives considered.

See the [organization roles and permissions matrix](permissions.md) for staffing, inventory and warehouse actions.

In **Members**, an Admin creates a named Operator account. Show removal only for Operator memberships. The API must enforce the same rules on direct requests and check both the acting member and the target’s current membership inside the write transaction. Removing access affects only the selected organization. Commit the membership change and its audit event together, identifying the organization, actor, affected user, action and time.

| Acceptance case | Expected result |
|---|---|
| Admin adds and later removes an Operator | The Operator can use stock workflows after joining. After removal, the next request from an already-open stock screen is denied. Prior postings and audit attribution remain accessible to authorized members. |
| Admin tries to assign the Admin role or change or remove an Owner or Admin | The API denies the mutation. Membership and successful-change audit history remain unchanged. An Operator cannot use staff-management actions. |
| An Owner promotes the target after the Admin opens Members | When the Admin submits the old removal action, the API observes the target’s current Admin role and refuses removal. Also verify that demoting or removing the acting Admin blocks their next staffing action. |
| The same people belong to two organizations | Removing an Operator in one organization preserves their access in the other. An Admin grant in one organization confers no staffing authority in the other. |

Verify the Owner’s existing promotion, demotion and removal workflows alongside the new Admin path in the browser and API. Warehouse deactivation uses a separate permission and the acceptance criteria below.

#### Company-managed staff accounts

The Owner creates a staff login in **Members**, selects Admin or Operator, and hands the employee their login and a one-time setup code. Admins can create Operators. Each login belongs to one organization. The employee chooses a password at first use and enters the existing workspace.

| Acceptance case | Expected result |
|---|---|
| Provision | Create the identity, organization membership and audit event together. Reject duplicate login codes. The employee supplies no email address or warehouse. |
| First sign-in | A code expires after 24 hours and succeeds only once. The employee uses their staff login and password for subsequent sessions. |
| Recover access | An authorized manager issues a fresh code. Existing credentials, sessions and prior codes cease to grant access. |
| Offboard | End the staff login’s access and retain its identity on inventory and audit records. Existing personal accounts keep their other memberships when removed from one company. |

See the [onboarding change log](onboarding-change-log.md) for the transition and verification.

#### Staff access history

**Implemented locally · 28 Nov 2026.** Members provides a read-only **Members → Access history** view of those events for the current Owner of the selected organization. Show who performed each action, the affected staff identity, the timestamp and the role change where applicable. Include creation, first password setup, credential resets, role changes and removal. Keep passwords and setup codes private.

| Acceptance case | Expected result |
|---|---|
| An Owner reviews a removed login | Creation and removal remain visible with actor and time, even if the employee never activated the login. Current Members lists active memberships. |
| An Admin creates or removes an Operator | The Owner sees the event. Hide the history view from Admins and Operators and deny their direct API reads, including requests for their own actions. |
| A person owns one organization and is an Operator in another | Check the current role in the requested organization on every read. Return only that organization’s staff events and deny the history request in the organization where the person is an Operator. |

#### M2 warehouse-control rules

The pilot uses three built-in roles. Operators handle routine receipts, issues and transfers, including posting their own drafts. Owners and Admins handle exceptions. Operators who discover a mistaken warehouse or posting contact either role. Warehouse management retains each location’s ID and history. The [warehouse lifecycle research](#warehouse-lifecycle-research) records the precedents.

| Workflow | Implemented pilot rule |
|---|---|
| Mistaken or closed warehouse | Under **Warehouses → Manage warehouse**, rename a typo or deactivate an unused location. Every SKU must be at zero, all receipt, issue and transfer drafts and all outstanding purchase quantities assigned to it must be resolved, and one other active location must remain. Inactive warehouses remain in history. An Owner or Admin reactivates before any new correction. Each status change records the actor and time. |
| Abandoned draft | An Owner or Admin cancels the reviewed receipt, issue or transfer revision with a reason. Post and Cancel are mutually exclusive. A cancellation creates zero movements and retains the document. Resume by creating a new draft. |
| Opening stock | An Owner or Admin enters one baseline per SKU and warehouse before its first posting. Use nonnegative whole units, local effective date, approved source record reference, and nonnegative unit cost in organization currency. Approval is evidenced by the source reference and the authenticated posting actor. Zero records a baseline without a movement. Later postings must be dated on or after the baseline. |
| Reversal | An Owner or Admin enters a reason and date on or after the original movement. Both transfer legs reverse together or neither commits. Each reversing movement links to its original. A reversal is allowed once and must preserve nonnegative historical closing stock at every affected warehouse. |
| Count | An Owner or Admin records observed stock at the end of the selected business date, reviews the expected balance and signed variance, then posts. A change to the SKU’s warehouse ledger requires a fresh review. Zero variance still records the count. Ordinary stock postings for that SKU and warehouse must use a date after the completed count. Record corrections on an open day with the original event in the reason. M3 permits a [reviewed PO arrival](m3-purchasing-and-sales.md#receiving-after-a-physical-count) on the count date when an Owner or Admin verifies that the goods arrived after counting and the count excluded them. A later count still blocks approval. |
| Adjustment | An Owner or Admin reviews a signed, nonzero whole quantity with a reason. Negative adjustments use daily closing-balance checks. A retry of a reviewed entry returns the same document. |
| Periods | The pilot uses per-SKU, per-warehouse count cutoffs. A broader physical posting lock remains a pilot decision. M5 closes management valuation separately. Formal valuation remains in M5. |

### Dependencies for M3 and later milestones

| Milestone | Work to schedule and verify |
|---|---|
| M3 sales and returns | When reservations ship, enforce available stock on direct issues, outgoing transfers, supplier returns and stock-decreasing reversals or adjustments. Preserve historical nonnegative-balance checks. Accept an observed count below reserved stock and expose the shortage for resolution. Extend warehouse closure checks to unresolved arrival reviews, open sales lines, reservations and pending physical returns. Test cancellation and closure concurrently. |
| M4 billing and cash | Link invoices, bills, credits and payments to their sources without posting a second stock movement. PQERP issues new pilot sales invoices at cutover. Confirm registration requirements, transport-document ownership and references before live dispatch. Confirm refund authority before posting cash refunds. |
| M5 valuation | Retain source movement, original cost, effective date and posting time. Define same-date ordering and how an approved late receipt affects previously reported costs. Include inactive warehouses in historical valuation. |
| M6 reporting | Label each quantity by scope and date. Verify that Main can hold 13 mugs while one PO shows 6 received and 4 outstanding. Retain inactive warehouses in historical reports. Historical reservations require their own dated records. |
| M7 integrations | PQERP owns stock at mapped warehouses. An accepted external order starts a Sales draft. The native dispatch workflow posts the shipment. Test duplicate and out-of-order events, reconciliation and inactive warehouse mappings. |
| M8 release | The Fieldstone restore reconciled movements, balances, open order lines, reservations, fulfilment and cash. Repeat the recovery drill on the intended deployment. Verify production grants and revisit damaged-stock handling and statutory document issuance with the pilot. |

### M0 walkthrough for the first inventory slice

**UI inspiration.** The two dashboard screenshots suggest a light layout with left-hand navigation, clear page headings, and a prominent primary action. One idea for the SKU screen is to show the selected warehouse and on-hand quantity above a compact movement table. An operator could see the signed quantity and open the source receipt from the same row. These are optional design ideas.

The agreed scope starts with an empty organization and ends when an operator can explain a warehouse balance by opening its source receipt. Stock changes only on posting. The walkthrough uses the proposed defaults below wherever the decision register still calls for owner input.

| Step | What the user does | What is saved and what the user sees |
|---|---|---|
| Set up | Sign in, create an organization, select its stock-cost currency and business time zone, and create the Main warehouse. | Save the organization, creator’s owner membership, currency, business time zone, and warehouse. Catalog and movement history start empty. |
| Create SKU | Create product “Travel mug” with SKU code `MUG-BLUE` and base unit “each”. | Save the organization-owned product and its linked SKU, code, and base unit. Record who created it and when. Main shows 0 each. Creating the SKU generates no movement. |
| Receive | Start a receipt, select Main and MUG-BLUE, enter the delivery date, quantity and unit cost, optionally copy the packing-slip reference, and save the draft. | Save a stable receipt ID, organization, warehouse, draft status, creator, received date, optional delivery reference, and a line with SKU, quantity, base unit, unit cost, and organization currency. Reopening the draft restores those values. Saving or editing it has no stock effect. |
| Post | Review the draft and select **Post receipt**. | Check current membership, posting permission, draft values, and organization ownership of every linked record. In one transaction mark the receipt posted, freeze its lines, record posting actor, time, and effective date, append a positive movement per line linked to that receipt line, and record the linked posting audit event. A failed transaction leaves the draft and stock as they were. |
| View on-hand | Open MUG-BLUE and select Main. | Read the sum of signed posted movements for this organization, warehouse, and SKU through the selected cutoff. Show quantity and base unit. Viewing the balance creates no stock record. |
| Trace receipt | Open movement history from the balance and select the receipt on a movement. | Keep the same SKU, warehouse, and cutoff. Each receipt row shows the effective date, signed quantity, base unit, and source receipt ID. Its link opens the posted receipt with original quantity, cost, currency, posting actor, time, and linked audit event. Navigation is read-only. |

**Roles and posting authority (proposed).** Owner and Operator are built-in roles. Both can create SKUs, prepare receipt drafts, post receipts, and view balances, movements, and source receipts. The Owner also manages organization setup, members, and role assignments. Propose adding a custom role editor only when the pilot identifies a job that the built-in roles cannot cover. Viewing stock, creating SKUs, preparing drafts, and posting receipts are separate grants. Only members with posting permission can post, including when they prepared the draft themselves. The API checks the member’s current permissions on each request.

**Receipt dates and audit (proposed M1 policy).** A member with receipt-posting permission may record a missed delivery using the actual received date. Save this date on the editable draft. Reject future receipt dates at posting. The received date determines which day includes the movement in stock history. The server separately stamps the actual posting time. Preserve both dates, the actor, and the receipt link in the posting audit event. Posted dates and quantities are immutable. Correct a posted error through a linked adjustment or reversal when that workflow arrives in M2.

**Cutoffs and corrections.** Interpret “today” and closing stock using the organization’s business time zone. Save the effective local date and the server posting instant in UTC. A closing balance for Monday sums movements effective through Monday, including late receipts now known. The audit timestamp establishes which movements were known when a prior report ran. If the pilot closes periods, propose an inclusive closed-through date: a posting effective on or before it is refused for every role. Preserve the actual delivery date and escalate the exception for an approved open-period correction. Agree that correction workflow before using period locks in production. Before live stock is entrusted to the system, demonstrate a linked correction of a mistaken receipt, including the reason, actor, original receipt and resulting balance.

**Audit and evidence.** The warehouse movement explains the quantity. The linked, read-only posting event identifies the organization, source receipt, actor, action, outcome and server time. Authorized users can follow the receipt to its movements and audit event in either direction. Preserve the original unit, quantity, cost, currency and dates on posting. Denied posting attempts belong in restricted access logs with actor, time and outcome. They create no successful posting event. A packing-slip reference helps staff investigate a possible double entry across separate drafts.

**Repeat submission.** Post against the saved draft ID. If an authorized caller double-clicks Post, retries after losing the response, or posts concurrently from two tabs, return the same posted receipt and original posting details. Exactly one transition, one set of movements, and one posting audit event may commit. Reject attempts to change posted values. A separately created draft represents a separate receipt even when its line values match.

#### M1 acceptance scenarios for this slice

Use an isolated, newly created organization. The walkthrough below uses INR as example data. Each failure case starts from the stated balance and draft state.

| Scenario | Action | Expected result |
|---|---|---|
| Fresh setup and catalog | Follow setup and create MUG-BLUE in Main. Try creating another SKU with code ` mug-blue ` in the same organization. | Exactly one SKU exists under the proposed code rule. The duplicate is rejected. On-hand is 0 each and history is empty. |
| Draft and post | As an operator, save 10 each at INR 125.50 per each. Reopen it, then post. | While draft, balance is 0. After posting, Main shows 10 each. History shows one +10 row. Its link opens the same receipt with INR 125.50 per each, operator, posting time, and one linked posting event. |
| Repeat after timeout or concurrent click | Starting at 0 with one saved 10-each draft, post the same ID from two tabs, then retry after a lost response. | Every successful response identifies the same receipt. Reload shows 10 each, one +10 row, and one posting event. Editing the posted quantity to 12 fails and leaves all three results intact. |
| Separate delivery | From 10 each, create a new receipt for 4 each at INR 130.00 and post it. | Main shows 14 each. The +10 and +4 rows open distinct receipts with their respective costs. If the second delivery was received the following day, the first day’s closing balance is 10 each. |
| Invalid quantity or cost | From 10 each, try to post a receipt for 0 each, then one with negative cost. | Each submission identifies the invalid field. Balance remains 10, with only the original movement and posting event. |
| Missed delivery | Starting at 0, an Operator records 10 each received Monday and posts on Tuesday. Retry the same receipt, then try to edit the posted date. | Before posting, the recorded balance was 0. After posting, the Monday closing balance recalculates to 10 and Tuesday on-hand is 10. History contains one +10 movement effective Monday. The linked audit event identifies the Operator and Tuesday posting time. The retry adds nothing and the date edit is rejected. |
| Permission revoked after opening a draft | An Operator opens a 3-each draft. The Owner removes their membership before they post from the still-open tab. | The API denies posting, records the denial, and leaves the draft, ledger and posting-event count unchanged. The Owner can reopen the draft and post it once. |
| Stale review | Two staff open a draft for 10 each. One saves 12. The other posts the version reviewed at 10. | Reject the stale submission and show the current draft. After reviewing 12, posting creates one +12 movement. |
| Atomic failure | From zero stock, interrupt posting a 10-each draft after the movement write and before the audit event commits. Reopen the receipt and retry. | Before retry: draft, 0 on hand, no committed movement or posting event. After retry: posted, 10 on hand, one movement and one posting event. |
| Date boundary | Set business time zone to Asia/Kolkata. At 00:15 Tuesday local time, post a Tuesday receipt, then attempt a Wednesday receipt. | Tuesday is accepted even though UTC is still Monday. Wednesday is refused and its draft has no stock effect. |
| Closed period (if selected for launch) | Close through Monday. On Tuesday attempt to post a receipt effective Monday, then post a distinct delivery effective Tuesday. | The first draft stays unposted with a cutoff explanation. Tuesday’s delivery posts normally. Monday’s closing balance stays fixed. |
| Organization boundary | A member of another organization requests the first organization’s balance, history, and receipt by ID and tries to post its draft. | No protected records are returned. Posting is denied and neither organization’s stock or receipt state changes. |

### M1 direct stock issues

An operator takes three blue travel mugs from Main for a showroom display. Start with a posted receipt for 10 each. In Inventory, select MUG-BLUE, choose **Issue stock**, enter 3 each, the date the mugs left Main, and the reason code “Display / sample” with the note “Showroom display”. Save and reopen the draft, review it, then choose **Post issue**. Main now shows **7 each**. Its history shows +10 from the receipt and −3 from the issue. Open the −3 row to see the saved issue ID, Main, SKU, base unit, quantity issued, reason, effective date, posting actor and server time, and the draft and posting history. Returning to stock retains the warehouse, SKU and cutoff.

**Ledger and source records.** The [direct issues migration](../apps/api/prisma/migrations/202611270003_direct_issues/migration.sql) preserves existing receipts. It enforces exactly one source per movement and a positive sign for receipts or negative sign for issues. The [stock model](../apps/api/src/modules/inventory/models/stock.ts) reads both sources within the same organization, warehouse, SKU and optional cutoff. The inventory history opens the matching source document.

**Draft and authority.** Keep one warehouse and one SKU per issue. Require a positive whole quantity in the SKU’s base unit, a valid local issue date and a reason code. Start with Display / sample, Internal use and Other. Allow a short note and require a nonblank explanation for Other. Preserve the selected reason and note on the posted source. Orders, reservations, transfers, counts, reversals and valuation belong to their existing milestones. Use the existing view, draft and post grants. Owners and Operators may post their own or another member’s issue draft, including a late entry under the same posting grant. Check current organization membership and grants on every read, edit, post and replay. Scope source IDs, SKU and warehouse to that organization.

**Audit and commit.** Create revision 1 and a linked creation event together. For each successful material save, increment the revision once and append one linked edit event in the same transaction. Record the issue, organization, editor, server time, resulting revision and before/after for each changed field (SKU, warehouse, quantity, issue date, reason code and note). Distinguish changed record IDs even if display names match. Equivalent normalized values keep the revision and history intact. Failed or stale edits add no event. Posting the reviewed revision freezes it and commits the actual posting instant, one negative movement effective on the issue date, and one linked posting event identifying the actor and revision. Drafts have zero stock effect. Denied requests use the existing restricted access log.

**Stock and date rule.** Use the organization’s local business day and inclusive daily closing balances. Reject future issue dates at posting. For a late issue, compute closing stock on its effective day and every subsequent movement day through today for the same organization, warehouse and SKU. Subtract the proposed quantity from each closing balance. If any result falls below zero, identify the first failing date, available quantity and requested quantity, and leave the saved draft available for correction. Zero is allowed. Group same-day movements by effective date. The effective date determines the closing stock reported with information available today. The server assigns the UTC posting instant and derives the actor from the authenticated session. A late entry carries the ordinary issue reason. Add a period lock before live use if the pilot formally signs off inventory periods.

**Audit protection.** Give the production application database role only the read and append privileges it needs on the business audit table. Use a separate database owner for migrations. Preserve original events when a correction is posted. This implements a scoped control aligned with NIST AU-8 and AU-9. Any broader compliance assessment depends on the pilot’s jurisdiction, operations and deployment.

**Concurrent posting.** Within one database transaction, lock the issue and check its reviewed revision. An authorized replay of the posted revision returns the original result before any new availability check. For a new posting, serialize stock writers for the same organization, warehouse and SKU using a database lock shared across documents and movement types. Acquire it before reading the committed balances and hold it through commit. A lock on one draft alone cannot protect two different drafts. On conflict, refresh the draft or available stock and explain what the operator can correct.

#### Direct issue acceptance and coverage

Each row starts with independent data. Run the API cases with pytest against the real Express API and isolated PostgreSQL, following the authenticated fixture in [test_receipt_audit.py](../tests/test_receipt_audit.py). Use separate sessions and synchronized requests for races. For every refused post, read back the draft, movement history, balance and audit events. Only successful postings may change them.

| Case | Action and observable result | Required coverage |
|---|---|---|
| Trace 10 → 7 | Receive 10 Monday, save the 3-mug display issue effective Tuesday. Reload shows Draft, balance 10. Post and reload. Monday closes at 10 with only the receipt. Tuesday closes at 7 with exactly +10 and −3. Both source links open the correct document. The issue shows “Showroom display”, posting details and one posting event. | pytest checks both cutoffs, signed rows, source IDs and audit. Playwright drives the entire walkthrough, opens both sources and checks the filter on return. Repeat the receipt checks on a database containing a receipt posted before migration. |
| Attributable edits | Owner saves 2 for Internal use. Operator changes it to 3 for Display / sample in one save. Reopening shows revision 2, one edit attributed to the Operator with time and both before/after pairs. Saving an equivalent trimmed note adds nothing. Posting retains the edit history. | pytest covers every editable field, no-op and rejected edits. Browser opens the saved draft and verifies both differences and the editor before and after posting. |
| Validation and stale review | Reject missing or unknown reason codes, Other with a blank note, and zero, negative or fractional quantities. Reject tomorrow’s issue at posting in the organization’s zone. A second editor holding revision 1 after revision 2 was saved cannot edit or post it (409). Reloading allows review and posting of revision 2. Subsequent edits fail. | pytest covers invalid saves, future dates, local midnight, stale edits/posts and immutability. Browser covers stale review, reload and successful resubmission. |
| Insufficient and exact stock | From 10, attempt 11. Show 10 available, 11 requested and the failing date. The draft remains editable, with no movement or posting event. Edit to 10 and post once. Closing stock is zero. Stock of another SKU or warehouse cannot cover a shortage. | pytest covers scoped balances and zero boundary. Browser checks the shortage message, saved draft and recovery to zero. |
| Replay and atomic failure | From 10, submit one 3-each draft twice concurrently and retry its reviewed revision after discarding the response. All successes return the same ID, actor and posting time. Balance is 7 with one debit and one posting event. Replaying an exact-stock issue also succeeds at zero. Force an audit write failure during a fresh post. The draft and original balance survive and a retry commits once. | pytest covers parallel and sequential API replay and stale revisions. Use the existing [transaction integration test](../tests/posting.integration.ts) pattern for fault injection. Browser reloads after a lost response and verifies the single posted source and balance. |
| Two distinct issues | From 10, race two distinct drafts for 6 each against the same stock. Exactly one posts. The other reports 4 available and stays draft. Final stock is 4 with one −6. Repeat with two drafts for 3 each. Both post once and final stock is 4. | pytest races independent connections against PostgreSQL and checks both source states and event counts. |
| Historical shortage | Monday receive 10, Wednesday issue 8, Friday receive 10. Today’s balance is 12. A Tuesday issue of 3 would leave Tuesday at 7, Wednesday at −1 and Friday at 9. Reject it and identify Wednesday (2 available). Tuesday, Wednesday and Friday still close at 10, 2 and 12. Edit to 2 and post on Friday. The revised closings are 8, 0 and 10, with a Tuesday movement and Friday posting audit. | pytest also checks an issue dated before the first receipt and a same-day receipt and issue. Browser verifies the historical shortage date and the unchanged cutoff balance. |
| Late entry and audit integrity | Receive 10 on Monday. Before Friday’s post, read Tuesday’s close of 10. Post 3 on Friday effective Tuesday. Tuesday now closes at 7. The issue links to a Friday posting event with the authenticated actor. Retrying preserves the original event and timestamp. | Browser verifies both dates and balances. pytest verifies that client-supplied actor or posting time cannot override server values. A PostgreSQL integration check using production-equivalent application privileges attempts UPDATE, DELETE and TRUNCATE on the audit table and verifies all are denied and the original events survive. |
| Receipt racing an issue | From zero, race a receipt of 10 and an issue of 3 effective the same day. If the receipt commits first, both post and stock is 7. If the issue checks first, it stays draft, the receipt leaves 10, and retrying the issue gives 7. | Exercise both lock orders against PostgreSQL with separate transactions. Reconcile the signed rows, documents and posting events after retry. |
| Access and isolation | Revoke an Operator after opening a draft. Posting from that tab is denied. The Owner can post it once. A member of a different organization cannot list, read, edit, post or replay the issue, read its audit, or use its SKU or warehouse IDs. | pytest covers scoped reads/writes, revoked access and replay. Browser checks denial from the open tab and confirms the Owner sees the unchanged draft. |

Run the existing receipt pytest, [Playwright workflow](../tests/receipt.spec.ts) and posting integration tests alongside the new coverage. Use real posted receipts to establish stock in each scenario. Keep the prior test run log as evidence for receipts only.

## 4. Business rules to design around

### Stock, units, and audit

- Track quantity per organization, SKU, and warehouse. Keep a base unit per SKU and preserve the conversion used on a posted transaction once alternate units are supported.
- Draft documents can be edited. Posting creates durable stock movements. Balances derive from those movements. A stored balance, if introduced for efficient reads, must reconcile to the movement history.
- Record both sides of an immediate transfer together. Correct posted operations with linked reversals or adjustments, with clear rules for cases where later activity prevents a simple reversal.
- Keep the stock ledger and audit history linked. The ledger explains quantities and movements. The audit history also covers actions such as SKU edits, permission changes, and integration reprocessing.
- Proposed first-release rules are warehouse-level stock, immediate transfers, and no negative on-hand quantities. For M1 receipt dates, apply the recommended posting policy in section 3. Define opening-balance dates separately before implementing opening stock.

### Valuation and cash

- For the M1 receipt, define **unit inventory cost** as the cost per base unit. Exclude recoverable purchase taxes and include non-recoverable purchase taxes attributable to the goods. Show this meaning beside the input. For example, given INR 100 per mug plus INR 18 GST, with no other costs or discounts, the expected cost is INR 100 if the tax is fully recoverable or INR 118 if wholly non-recoverable. In both cases receiving 10 mugs posts +10 each. The INR 18 is illustrative. Preserve earlier posted costs as entered because earlier receipts did not record tax treatment. [Ind AS 2, paragraph 11](https://www.mca.gov.in/Ministry/pdf/INDAS2.pdf)
- For Indian supplier bills in M4, link bill lines to receipts and capture taxable value, applicable GST components, rates and amounts, and invoice total from the supplier document. Determine credit eligibility separately. A receipt cost alone cannot reconstruct the tax invoice. [CGST Rules, Rule 46](https://cbic-gst.gov.in/pdf/amended-01012022-CGST-Rules-2017-Part-A.pdf)
- Capture the original unit cost, currency, quantity, and effective date of costed receipts early so later costing can use historical inputs. Use explicit decimal precision for quantities and money.
- Compare FIFO and **moving weighted average** on the same posted history. Decide separately whether users need an official valuation policy, and how that policy would affect posted financial records.
- Keep distinct dates for stock movement, invoicing, and payment. Use actual receipts and disbursements for the first cash-flow view. Derive unpaid balances from bills, invoices, and their allocations.
- Treat formal double-entry accounting, statutory statements and tax workflows, multi-currency settlement, and cash forecasting as explicit scope decisions. The first cash release covers operational cash tracking.

### Analytics and charts

| Metric or view | First definition to validate | Drill-down |
|---|---|---|
| On-hand stock | Net posted quantity by SKU and warehouse as of a cutoff | Stock movements |
| Available stock | Physical on-hand less Returns Hold and active reservations for the selected SKU and warehouse | Posted stock movements, hold entries and current reservations |
| Stock valuation | Remaining inventory at a cutoff, under the selected calculation method | Stock movements, original receipt costs, dated bill and credit allocations |
| Cash trend | External cash received and paid in each period, with internal transfers handled separately | Payments, expenses, and refunds |
| Outstanding balances | Open amounts on invoices and bills after payments and credits | Original documents and allocations |
| Gross margin | Recognized sales less associated cost of goods sold for the selected period | Invoice and credit portions matched to shipments, returns and costing records |
| Warehouse operations | Available below the configured SKU/warehouse minimum, confirmed order shortages and current fulfilment progress | SKU balances, thresholds and open order lines |
| Orders shipped complete on first dispatch | Share of eligible orders fully shipped on their first posted dispatch, grouped by that dispatch’s business date | First shipment and original sales lines, including split orders |

## 5. Implementation and verification

- **Web** — Next.js and TypeScript for screens, forms, reports, dashboards, and graphs.
- **API data in views** — Use TanStack Query (`@tanstack/react-query`) to fetch and cache data from the Express API. Scope query keys by organization and include the SKU, warehouse, and cutoff when they filter the result. Use mutations for actions such as posting a receipt. On success, refresh the affected receipt, on-hand quantity, and movement history from the API.
- **API** — Express and TypeScript for validation, authorization, business rules, and integration endpoints. Organize it by business module in a single backend.
- **Data and identity** — PostgreSQL and Prisma for persistence and migrations. Better Auth for identity and sessions. The API checks organization membership and permissions on each operation.
- **Project structure** — One repository with separate Next.js and Express apps. Add shared types only when both apps need the same contract. Keep writes behind Express so the UI, imports, and integrations all use the same posting rules.
- **Integrity** — Use database transactions for related writes and database-backed uniqueness or concurrency controls where overlapping requests could cause duplicates or invalid stock. Exercise those cases against PostgreSQL.
- **Data policy** — Start each organization empty. Build tables, charts, and summaries from persisted records. Use test records entered by us or created by isolated test fixtures. Keep fixtures and fabricated metrics out of normal startup and the product UI.
- **Milestone verification** — Demonstrate the happy path through the UI. Exercise invalid inputs, insufficient permissions, duplicate requests, and organization boundaries. Reconcile stock and cash totals to source records. For deployed milestones, record migration, recovery, and monitoring checks that apply.

### MVC structure

Use Model–View–Controller across the two applications. Organize each business module consistently, starting with catalog and inventory. The planned paths below are relative to the repository root.

| Part | Planned location | Responsibility |
|---|---|---|
| Views | `apps/web/src/views/<module>/` | Render screens and forms, submit user actions to the API, and display results and errors. Next.js page entries under `apps/web/src/app/` select and compose these views. |
| Routes and routers | `apps/api/src/modules/<module>/routes/` | Each module exports an Express router. A route maps an HTTP method and path to middleware and a controller action. The API mounts each module router at its base path. |
| Controllers | `apps/api/src/modules/<module>/controllers/` | Read validated request inputs and authenticated organization context, enforce action permissions, invoke a model operation, and map its result to an HTTP response. |
| Models | `apps/api/src/modules/<module>/models/` | Own domain rules, organization-scoped queries, and transactional writes through Prisma. The shared database schema and migrations live under `apps/api/prisma/`. |

For example, the receipt view submits the saved draft ID to `POST /api/inventory/receipts/:id/post`. The inventory router dispatches to the receipt controller. After checking posting permission, the controller calls the receipt model with the organization, actor, and receipt ID. The model owns the atomic posting and duplicate-submission rules in section 3. The controller returns the posted receipt, and the view uses its ID to open the source record.

## 6. Discovery plan and reference apps

Use the same scenario in each product where it fits. Create two SKU variants, receive one SKU twice at different costs, move some units to another warehouse, and count a discrepancy. For finance, create an invoice, record payment on a later date, and trace the cash movement. Record what the operator enters, when balances change, and how to explain the result.

- Study warehouses, transfers, adjustments, and move history in [Odoo Inventory](https://www.odoo.com/app/inventory).
- Study item groups, SKUs, and composite items in [Zoho Inventory](https://www.zoho.com/in/inventory/free-inventory-management-software/).
- Study stock ledger and valuation behavior in [ERPNext](https://docs.frappe.io/erpnext/fifo-and-moving-average).
- Study invoices, payment timing, and cash dashboards in [Zoho Books](https://www.zoho.com/in/books/help/home/).

### Research applied to the first inventory slice

| Source and scope | Planning consequence |
|---|---|
| GS1 defines GTIN for identifying trade items across organizations. EPCIS distinguishes the time of an event from the time a repository records it. [GS1 GTIN](https://www.gs1.org/standards/id-keys/gtin) · [GS1 EPCIS](https://ref.gs1.org/standards/epcis/) | Use an internal SKU for this pilot. A future barcode or GTIN can map to it. Borrow the two-time distinction for receipt dates and audit timestamps. Confirm with the pilot whether any products need lot, serial, or expiry tracking before finalizing scope. |
| NIST describes least privilege, audit record content, and protection of audit information in AC-6, AU-3 and AU-9. [NIST SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) | Check current permissions at posting, restrict access to logs, and give business users read-only access to authorized audit history. The pilot decides whether one person may both prepare and post. |
| HTTP specifies when a client may retry a request. POST requires application-defined retry semantics for this workflow. [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) | Post a specific saved draft and its reviewed revision. Commit the stock movement and audit event together. Replaying the successful revision returns its original result. A stale or changed revision requires review. |
| ERPNext’s stock ledger links movements to source vouchers. Microsoft Business Central supports inventory period closure to protect finalized balances. [ERPNext stock ledger](https://docs.frappe.io/erpnext/stock-ledger) · [Business Central inventory periods](https://learn.microsoft.com/en-gb/dynamics365/business-central/design-details-inventory-periods) | Give operators a link from the balance to its source receipt. Allow late receipt entry in open periods. Validate the need for a formal close with the pilot. |
| IAS 2 addresses inventory cost and cost formulas, including FIFO and weighted average for ordinarily interchangeable items. [IFRS Foundation, IAS 2](https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/) | Preserve original receipt cost inputs in M1. Before M5, confirm the pilot’s accounting framework and treatment of freight, discounts and subsequent cost changes with its accounting owner. |

### Research applied to direct issues

The [inventory standards and verification guide (PDF)](../output/pdf/pqerp-inventory-standards.pdf) maps the agreed controls to release evidence and identifies statutory questions for the pilot.

| Evidence | Recommendation for the pilot |
|---|---|
| Oracle Inventory supports miscellaneous issues to departments or projects and reason codes for reporting. [Oracle Inventory User’s Guide](https://docs.oracle.com/cd/E18727-01/doc.121/e13450/T291651T292013.htm) | Use a short reason list so staff can total display or sample issues across warehouses. Keep the note for details such as “November showroom display”. Use this issue when the mugs leave tracked stock. Moving saleable mugs to another tracked location belongs to transfers. |
| ERPNext links a submitted stock entry to its ledger. Its reconciliation example shows a backdated change being refused because a later issue would run short. [Stock Entry](https://docs.frappe.io/erpnext/stock-entry) · [Historical shortage example](https://docs.frappe.io/erpnext/why-does-my-stock-reconciliation-show-a-wrong-difference-amount-or-not-match-the-general-ledger) | Link each signed movement to its document and validate the entire affected balance history. M1 captures local dates, so use daily closes. A same-day receipt can cover a same-day issue even when the physical order is unknown. |
| Business Central supports a formal inventory close and records who closed or reopened a period. [Inventory periods](https://learn.microsoft.com/en-gb/dynamics365/business-central/design-details-inventory-periods) | Ask whether the pilot signs off stock at a cutoff. A shortage check protects quantities. A period lock also protects a signed-off positive balance from changing. |
| NIST SP 800-53 AC-5 leaves the choice of duties to separate to the organization. AC-6 addresses least privilege, AU-3 audit content and AU-9 protection of audit information. [NIST control catalog](https://nvlpubs.nist.gov/nistpubs/specialpublications/NIST.SP.800-53r5.pdf) | Allow self-posting for routine issues if the warehouse already delegates that authority. Preserve the creator, each editor and the poster with their times. Keep business audit history read-only. |
| GS1 EPCIS distinguishes event time from repository record time. [GS1 ObjectEvent definitions](https://ref.gs1.org/epcis/ObjectEvent) | Borrow that distinction for the local issue date and actual server posting instant. Daily precision is a PQERP pilot choice. |

### Warehouse lifecycle research

| Reference | Documented behavior | Implication for PQERP |
|---|---|---|
| SAP Business One | Warehouse setup permits deactivation at zero stock with no open documents and allows reactivation. [SAP warehouse setup](https://help.sap.com/docs/SAP_BUSINESS_ONE/68a2e87fb29941b5bf959a184d9c6727/4506b9927d720487e10000000a155369.html) | Closest precedent for the implemented closure checks. Evaluate every SKU and draft in the warehouse, including both ends of an open transfer. |
| Zoho Inventory | Warehouse status actions sit in a settings menu. Inactivation can freeze remaining stock. Zoho recommends transferring it first. [Zoho warehouse actions](https://www.zoho.com/en-fr/inventory/kb/warehouses/warehouse-active-inactive.html) | Keep **View stock** visible. Warehouse management actions belong under **Manage warehouse**. Require stock to be moved before closure so goods stay available to operators. |
| Shopify | At least one location must remain active. A deactivated location can still support some inventory operations, including transfers and returns. [Shopify location management](https://help.shopify.com/en/manual/inventory-and-locations/locations/setup) | Keep one active warehouse. Revisit phased closure if orders, returns or reservations create a need to finish work at a closing location in M3. |

### Staff administration research

| Application | Practice relevant to PQERP |
|---|---|
| Shopify | User-management authority depends on the role and store or organization scope. A store user administrator can manage users for assigned stores. This supports scoping a staff change to the organization in which the actor holds authority. [User management requirements](https://help.shopify.com/en/manual/your-account/users/user-management-roles) |
| SAP Business One | Only a Superuser can grant authorizations through the Authorizations window. Warehouse activation and deactivation also have a specific authorization. These are precedents for separating sensitive grants from daily work. [General authorizations](https://help.sap.com/docs/SAP_BUSINESS_ONE/3c3b1c0fbaa44074936934be48b06b68/dc32958dcacf485f94cf6681ddef2eaf.html) · [Warehouse authorizations, p. 44](https://help.sap.com/doc/04688cec5620478ea24be266ce0a1eda/10.0/en-US/c30f04de51bb4a6b810537a8e6a278d1.pdf) |

## 7. Decision register

| Decision | Status and timing |
|---|---|
| Next.js, TypeScript, Express, PostgreSQL, Prisma, and Better Auth | Confirmed stack preference |
| TanStack Query for fetching API data in the Next.js views | Confirmed |
| Full MVC structure with explicit views, routers, controllers, and models | Confirmed architecture requirement. Section 5 defines the planned layout and responsibilities. |
| No hardcoded business records or dashboard data | Confirmed |
| Small online retailer with two warehouses | Working assumption. Confirm with the first pilot before live use |
| Built-in roles and optional custom roles | Implemented Owner, Admin and Operator grants. The [shared visual roles editor](permissions.md#shipped-access-controls) supports one named role per membership. JSON portability is deferred. |
| Delegated warehouse management (implemented) | Owners can create staff accounts as Operator or Admin, change between these roles, or remove access. Admins have Operator catalog and stock permissions plus warehouse creation, rename and name-history access in that organization. Admins can onboard and offboard Operators. Only Owners appoint and revoke Admins. Staffing changes and their audit events commit together. Owners and Admins can deactivate and reactivate warehouses. |
| SKU uniqueness, quantity precision, and base-unit rules | Implemented trimmed, uppercase SKU codes unique within an organization and positive whole-unit entries in each. Validate fractional units with the pilot. |
| Opening balances, adjustment reasons, transfer lifecycle, and backdating | Implemented the opening, count cutoff, reasoned adjustment and reversal rules in the M2 warehouse-control table. |
| Repeat PO deliveries and receiving after a count | Repeat deliveries on the same PO line are implemented, including multiple deliveries on an open business date. Pilot decision on 28 Nov 2026: Main uses end-of-day counts. Staff can submit a documented same-date PO arrival for Owner/Admin review. A separate daytime-count workflow remains deferred. [M3 counting policy](m3-purchasing-and-sales.md#receiving-after-a-physical-count) |
| Staff access history (implemented locally) | Only the organization’s Owner may read staff access history. See the [view and API acceptance cases](#staff-access-history). |
| Staff onboarding (implemented locally) | Managers provision a company login and hand over a one-time setup code. See [company-managed staff accounts](#company-managed-staff-accounts). |
| Admin management of Operators (implemented) | Delegate organization-scoped Operator onboarding and offboarding to Admins. Owners retain authority over Admin appointments and revocations. See the [staffing acceptance cases](#delegated-operator-access). |
| Warehouse closure permission (implemented) | Owner and Admin share the warehouse status grant. Deactivation checks each SKU balance, open stock drafts, outstanding PO lines and the last active warehouse. Reactivate before posting a correction. |
| Bundle assembly versus fulfillment from components | Decide before bundle work in M3 |
| Currency, cash accounts, payment timing, and accounting scope | Receipt costs use the organization currency and up to four decimal places. The [M4 Finance plan](m4-finance.md) defines operational cash scope. Confirm account opening balances and pilot settings before live use. |
| Cost evidence and official valuation policy | Define the [source records](m4-finance.md#m4-evidence-for-m5-valuation-and-margin) before M4 bill matching. Use the [agreed management reporting scope](m5-inventory-valuation.md). Option 2 governs management late-cost adjustments. Finance confirms the applicable framework, opening costs, official method, recognition dates and statutory corrections before adopting official figures. |
| Finance approval and evidence policy | Implemented locally in M4. The [adopted defaults](m4-finance.md#adopted-pilot-approval-defaults) cover staffed and sole-owner operation, with no initial monetary threshold. The pilot owner assigns reviewers before rollout. Fieldstone verified independent review during the [M8 rehearsal](m8-acceptance.md). See the [milestone map](#finance-controls-milestone-map). |
| Commerce event and stock ownership | Import order creation as a Sales draft. The source store owns the external order identity. PQERP owns warehouse quantities, reservations and dispatch. |

### Pilot questions after M1

The following questions compare the implemented M1 scope with the pilot’s actual operations. INR remains example data.

| Area | Pilot review |
|---|---|
| Pilot and receiving responsibility | Validate the small retailer pilot and confirm whether an Operator may post their own draft. Identify any clerk who must prepare without posting. Confirm whether that role is needed at launch. |
| SKU identity and units | Compare trimmed SKU codes case-insensitively within each organization. The current catalog uses whole quantities in “each” and exposes no unit editing workflow. Confirm fractional units, barcode scanning, and any mandatory lot, serial or expiry tracking against a real delivery. |
| Receipt costs | Require a nonnegative unit cost with up to four decimal places and one currency selected at organization setup. Confirm the pilot currency and whether free stock at zero cost is valid. |
| Effective date and opening stock | M1 permits late receipts under normal posting permission and retains the server posting time. Confirm whether the pilot already closes inventory periods and needs a posting cutoff at launch. M2 subsequently established the inclusive per-SKU, per-warehouse count cutoff. The pilot adopted end-of-day counting at Main. Confirm the business time zone, and whether opening stock is needed at launch. Owner/Admin review documented post-count PO arrivals. |

### Agreed M1 direct issue policy · 27 Nov 2026

| Decision | M1 policy |
|---|---|
| Posting authority | Owners and Operators may post their own or another member’s issue draft. Each post and replay checks current membership and permission. |
| Reason | Require Display / sample, Internal use or Other. Require a note for Other. Preserve the reason, note and draft edit history on the posted issue. |
| Late issues | Use the actual local issue date and actual UTC posting instant. Permit late entry under the ordinary posting grant when all affected daily closing balances stay nonnegative. |
| Pilot sign-off | Establish whether the pilot formally closes stock periods before live use. If it does, enforce the inclusive cutoff for receipts and issues and agree the correction procedure before launch. |

Local verification passed for the receipt and direct issue regression suites. See the test run log for scope. The restricted database role is configured and verified locally. Confirm the pilot’s period closure and stock correction needs and verify the production role before live use.

### M2 immediate transfer decisions · 28 Nov 2026

| Decision | Implemented rule |
|---|---|
| Warehouse setup | Owners and Admins can add a named warehouse with zero opening stock. Names are trimmed and unique within an organization ignoring case. Warehouse IDs are retained, including for unused locations. Owners and Admins can rename under Manage warehouse. Each distinct rename and its audit event commit together. Linked documents display the current name and preserve the warehouse ID. |
| Transfer scope and authority | Each draft moves a positive whole quantity of one SKU between distinct warehouses in the same organization. Owners, Admins and Operators may prepare and post their own or another member’s draft. Posting and replay check current membership and the reviewed revision. |
| Effective date and stock | Both legs use the same organization-local transfer date. Future dates are refused at posting. A late transfer must leave every affected source daily close nonnegative. The first failing date is reported. |
| Posting and traceability | Lock both warehouse stock keys in ascending warehouse ID order using the same lock as receipts and issues. Commit the posted revision, two equal and opposite movements, and one posting event in one transaction. Either movement opens that transfer. |

## 8. Working across chats

Use this cycle for each milestone or workflow. One chat can cover a full cycle for a small slice. Split a larger slice across chats when planning, implementation, or verification needs its own discussion.

| Stage | Work | Finish when |
|---|---|---|
| **Plan** | Define the user workflow, business rules, scope, and acceptance scenarios. Record decisions that affect later work. | The expected behavior is clear enough to implement and verify. |
| **Implement** | Build the agreed workflow through the UI, API, and database. Keep related changes together. | The complete workflow can be exercised through its normal entry point. |
| **Debug and test** | Run the acceptance scenarios, investigate failures, fix defects, and rerun the affected checks. | The checks pass or a specific blocker is recorded with evidence. |

Start each chat with this plan, the relevant milestone, and the intended outcome. Close it by recording what was decided, what was verified, and what comes next. Keep setup and test commands in the relevant project documentation once there is runnable code. Add linked module specifications when their details outgrow this plan.

**First implementation** — The local application covers registration, organization and warehouse setup, Owner and Operator membership, product and SKU creation, one SKU line per receipt, versioned drafts, atomic posting, effective-date stock history and linked audit. The implementation uses whole units, nonnegative costs with four decimal places, and late receipts in the organization’s time zone. Closed periods and custom roles remain pilot decisions. The [README](../README.md) covers setup and verification.

**Verification** — The browser workflow and PostgreSQL checks cover draft and posted stock, receipt tracing, cutoffs, invalid values, concurrent retries, stale drafts, membership revocation, tenant isolation and failed audit rollback. The business-date check covers midnight in Asia/Kolkata. Confirm scope for opening balances and corrections before live use. Direct issues now use the same inventory balance and movement history. The test run log records the local verification.

### Test run log

| Date | Environment | Checks run | Result |
|---|---|---|---|
| 27 Nov 2026 | Local app, isolated PostgreSQL verification database | 2 pytest cases for saved unit-cost changes, audit attribution, equivalent costs and rejected edits. 1 Playwright scenario for the receipt workflow, historical balance cutoff, retries and access controls. 2 Node integration cases for transaction rollback and the business-date boundary. TypeScript checks for API and web. | All 5 tests passed. TypeScript checks passed. |
| 27 Nov 2026 | Isolated PostgreSQL and local API and web | 9 pytest cases, 2 Playwright workflows, 6 PostgreSQL integration tests, TypeScript and production web build. The migration preserved the source and quantity of all 17 pre-existing receipt movements. An isolated non-owner role with SELECT and INSERT on Audit was denied UPDATE, DELETE and TRUNCATE. | Passed locally. Production deployment and pilot verification remain open. |
| Recorded 28 Nov 2026 | Local development database and API | Applied the M1 migration, verified the restarted API connection as the non-owner login, and checked audit reads and appends plus denial of UPDATE, DELETE and TRUNCATE. Verified a separate owner can still run migrations. | Local database roles configured and verified. |
| 28 Nov 2026 | Production web build, installed Chromium headless shell and isolated PostgreSQL | 3 Playwright workflows, 11 pytest API cases, 7 Node integration tests, API and web TypeScript checks and production build. Verified transfer revision checks, operator permissions and revoked replay, tenant isolation, future dates, backdated shortages, rollback of both legs, concurrent replay, competing issue and opposite-direction transfers. Reran receipt and issue regressions. | Passed. The browser showed Main 7 and Showroom 0 after saving the draft, then Main 4 and Showroom 3 after posting. Both movement links opened transfer `cmwzbu6fz00uhddz2nngckaot`; a database read confirmed −3 and +3 with that ID. |
| 28 Nov 2026 | Local development database | Applied the M2 migration as the migration owner and granted the restricted API login SELECT, INSERT and UPDATE on Transfer. | Migration and privilege checks passed. |
| 28 Nov 2026 | Local development and isolated Chromium verification | Verified the live page loads and reloads after an isolated build. Checked mobile warehouse navigation and Back in the transfer walkthrough. After retiring removal, reran the transfer walkthrough and TypeScript checks. | Passed. The directory offered no removal action, an authenticated owner received 404 on the retired endpoint for unused Showroom, and the 7-mug transfer still reconciled. |
| 28 Nov 2026 | Isolated PostgreSQL, API and production web build | 12 API cases, 3 Chromium workflows, 7 PostgreSQL integration tests, API/web TypeScript checks and production build. Renamed stocked Showroom to Gallery. Verified name history, trimmed and duplicate names, blank input, stale edits, retry, Operator denial and tenant isolation. | Passed. Main retained four mugs and Gallery three. Both signed rows opened the same posted transfer under the updated name. |
| 28 Nov 2026 | Migrated local development and isolated verification databases | 4 Chromium workflows, 12 API cases, 7 PostgreSQL integration tests, TypeScript and production build. An Owner assigned an Admin, demoted and promoted that member, then removed access. The Admin created and renamed a warehouse and read its history. | Passed. Membership administration and access to a different organization were denied. A demoted Admin’s open rename form was denied on submission. |
| 28 Nov 2026 | Isolated PostgreSQL verification database, API and production web build | 19 API tests, 5 Chromium workflows, 7 PostgreSQL integration tests, API/web type checks and production build. Verified stale count review, 4 expected versus 3 observed, zero variance, retry, backdating, insufficient stock on transfer reversal, both reversal links, cancellation for all three draft types, simultaneous closures, closure versus draft creation, cancellation versus post, and Admin staffing after a target promotion. | Passed. The 7-mug transfer left Main at 4 and Showroom at 3 with the same transfer on both signed movements. A separate reversal restored Main to 7 and Showroom to 0. |
| 28 Nov 2026 | Local development database and web proxy | Applied the M2 stock-control migration and verified the restricted API login can read and append StockEntry records and lacks UPDATE permission on the table. Checked the session endpoint via the local web proxy and opened localhost:3000 in a clean Chromium session. The sign-in screen loaded. | Passed locally. Pilot acceptance, the need for formal closed periods, and production deployment remain open. |
| 28 Nov 2026 | Isolated PostgreSQL and Chromium, local development migration | Verified company-managed staff creation, first sign-in, role boundaries, setup-code expiry and reset, single-use activation and offboarding. Ran 19 API, 5 browser and 8 database tests, type checks and production build. | Passed locally. Verified development provisioning with rollback and compared existing user, membership, warehouse and audit counts. [Onboarding change log](onboarding-change-log.md) |
| 28 Nov 2026 | Isolated verification database and Chromium, local development data | Verified Owner-only staff history in the UI and API, organization isolation, Admin and Operator denial, Back navigation, filtering and retained staff identity after removal. Confirmed the existing Koko creation and removal events are readable with the local runtime login. | All 5 browser workflows, 19 API tests, 8 database integration tests, type checks and the production build passed. |
| 28 Nov 2026 | Isolated PostgreSQL, production web build and Chromium | Reproduced a stale setup-code panel after member removal, a consumed setup code needed again after interrupted automatic sign-in, a missing receipt destination selector, and a workspace startup error after an HTML gateway response. Added browser regression coverage. | All 8 browser workflows, 19 API tests and 8 database integration tests passed. TypeScript checks and production build passed. |

### Debugging follow-up, 28 Nov 2026

- Staff setup now switches to ordinary sign-in as soon as activation succeeds. A browser test returned HTTP 503 for the first automatic sign-in, then reached Inventory with the same login and the password the user had just set.
- Members now clears the creation form after success and displays the setup code only while its recipient is in the current member list. The browser test removed the member, checked that the code panel disappeared and verified the Owner could still read the removal event.
- The receipt form now shows the receiving warehouse on creation and draft edit. The browser test opened Receipts with Main selected, chose Showroom, edited the draft cost twice, posted and verified 10 units at Showroom. The separate transfer test verified seven mugs split four and three, with both signed movements opening the same transfer even after Showroom was renamed.
- Startup reads now have a 15-second timeout and the session and organization loading screens offer a retry on failure. Browser tests recovered from an HTML 502 response and a stalled session request. The local development session endpoint also returned HTTP 200. These simulations establish recovery behavior. The cause of the earlier intermittent loading incident is still unconfirmed.

- Reproduced a same-tab session bug on localhost:3000. After signing out, the API accepted the next login while the browser stayed on the sign-in form. Successful sign-out now reloads the workspace to start a fresh client session. Verified signup, sign-out and sign-in on the development server with a disposable account. All three isolated workspace browser tests passed, including switching to a second new Owner in the same tab. API and web TypeScript checks passed.

- Reviewed Inventory, Catalog, Receipts, Issues, Transfers, Warehouses and Members in Chromium at 1280px and 390px with isolated records. Removed the duplicate Receive stock title, aligned adjacent fields when help text wraps, grouped related warehouse and document fields, and constrained the three stock-entry forms to a readable width. Verified equal quantity and cost input heights, desktop alignment, phone stacking and no page-wide horizontal overflow on those screens. All nine browser workflows, TypeScript checks and the production build passed.

- Corrected column drift in populated audit histories and workspace lists. The receipt, issue and transfer histories now align event, actor and time across rows and stack them on phones. Measured populated Catalog, Members, Receipts, Issues and Transfers rows in Chromium at 1280, 768 and 390 pixels and visually inspected the transfer audit panel. Added column and stacking assertions to the seven-mug transfer walkthrough. All nine browser workflows, TypeScript checks and the production build passed.

### M3 purchasing verification

**28 Nov 2026.** Purchasing now supports organization-scoped suppliers, multi-line purchase orders and partial deliveries into one receiving warehouse. Quantities use whole base units. The agreed and actual unit costs use the organization currency with up to four decimal places. The receiver can change the actual unit cost for a delivery. All members can prepare orders and post deliveries. Owners and Admins confirm commitments and cancel all outstanding quantities on a reviewed order with a reason. The pilot UI and API accept up to 50 lines per order or delivery. Order references are unique within an organization.

Each line has a stable identity, including repeated SKUs. Outstanding equals ordered less net received less cancelled. Confirmation posts zero stock. A delivery commits its linked single-line receipts, movements, fulfilled quantities and audit events in one transaction. An exact authorized replay uses the original delivery and receipts. A different payload with the same organization-scoped request ID is rejected. Reversing a receipt reopens its received units and retains prior cancellations. Open lines, including draft orders, block warehouse closure.

| Isolated acceptance run at Main | Mugs on hand | Notebooks on hand | Outstanding mugs / notebooks | Evidence |
|---|---:|---:|---:|---|
| Confirm 10 × INR 125 and 5 × INR 45 | 0 | 0 | 10 / 5 | Confirmed PO |
| Post the first delivery | 6 | 5 | 4 / 0 | Two linked receipts under one delivery |
| Replay the same request | 6 | 5 | 4 / 0 | Identical delivery and receipt IDs, movements, receipt histories and PO history |
| Receive the last 4 mugs | 10 | 5 | 0 / 0 | Closed PO. Each movement resolves to its delivery and original order line |
| Separate run, cancel the remaining 4 | 6 | 5 | 0 / 0 | Closed PO, 4 cancelled mugs and no new movement |

- **Migration.** Restored a populated verification backup into a new PostgreSQL database and applied migration 202611280006. All 15 legacy application tables matched their pre-migration row counts and row-content hashes, including 512 receipts, 108 transfers, 916 movements and 3,006 audit events. The audit grant snapshot also matched. The restricted login subsequently read historical receipt `cmwz1jj2f0009ddlxuf9bteb1`, its existing event and movement `cmwz1jj57000bddlxbtd1ljx9`. It lacked UPDATE, DELETE and TRUNCATE on Audit.
- **Atomicity and concurrency.** A count cutoff on the second line rolled back the first line. A forced failure on the final PO audit event rolled back both postings and the delivery. A retry then succeeded. Two distinct requests competing for the last four mugs produced one success and one conflict. Concurrent warehouse closure and PO creation allowed exactly one operation. A linked reversal reopened only the reversed quantity.
- **Access and regressions.** The final production web build and API used the isolated database and restricted runtime login. All 23 pytest API cases, 11 Chromium workflows and 9 PostgreSQL integration tests passed. Tests exercised Admin confirmation, Operator posting, demotion, revoked replay and cross-organization access. Standalone receipt, issue, count and transfer scenarios passed. Moving three of seven mugs gave Main 4 and Showroom 3. Transfer reversal restored 7 and 0. API and web TypeScript checks passed.
- **Local rollout.** Applied the same additive migration to the local development database and granted the runtime login access to the five new tables. All legacy row hashes and audit grants matched afterward. Its three standalone receipts remain readable. Acceptance data was created only in the isolated copy.
- **Pilot decision.** The initial purchasing slice passed its acceptance tests. Main adopted end-of-day physical counts for the pilot on 28 Nov 2026. Count review identifies the closing date and warehouse; PO receiving previews the applicable cutoff. The [daytime-count proposal](m3-purchasing-and-sales.md#receiving-after-a-physical-count) is deferred until the warehouse identifies a need. The [dependency and regression checklist](m3-purchasing-and-sales.md#delivery-sequence-and-regression-checks) covers the shared ledger and posting paths. Revisit the defaults if the pilot requires split destinations, case buying, foreign-currency orders or approval thresholds. Sales and returns remain future slices.

[Purchasing walkthrough](../screenshots/README.md#purchasing) · [Role matrix](permissions.md) · [API acceptance cases](../tests/test_purchasing.py) · [Browser acceptance cases](../tests/purchasing.spec.ts)

- **Receipt-date preview, 28 Nov 2026.** Two purchasing browser scenarios and all 23 API tests passed on the isolated database. A count committed while a receiver had a slip open triggered server rejection, refreshed the line warning and preserved the slip and quantity. Reopening the form showed the warning before submission. Valid partial and final receipts still posted. TypeScript and production build passed.

### Manual purchasing check · 28 Nov 2026

| Local order | Observed result | Next manual check |
|---|---|---|
| PO-TEST-002, TEST-MUG-02 at Main | The tester posted 6 of 10. Inventory showed a single +6 movement and 6 on hand. The saved line showed 6 received, 0 cancelled and 4 outstanding. No physical count was recorded for this test SKU. | Receive the final 4 on this same line. Expect 10 on hand, 0 outstanding and a closed single-line PO. This final step passed in isolated automated coverage and remains pending for this manual run. |
| PO-TEST-001 at Main | The 28 November count closed the date for MUG-BLUE-350 and NB-A5-KRAFT. Both warnings showed 29 November as the earliest eligible date. The saved order still showed 0 received and outstanding quantities of 10 and 5. | The cutoff warning was observed. Continue using the actual arrival date for a subsequent delivery. |

The local successful manual receipt covered one SKU. The two-line delivery and exact retry results above come from isolated verification.

### Pilot count policy decision · 28 Nov 2026

Adopted end-of-day counts for Main. Post physical movements for the day before counting; each completed count closes the selected SKU and warehouse through its effective date. A PO can receive multiple deliveries on any eligible date. Consider daytime counting only if Main confirms an operational need.

Reviewed the shared stock cutoff, receipt-date preview and permissions. Existing enforcement covers the adopted rule. Added the warehouse and inclusive closing date to the physical-count review so staff see the consequence before posting. Verification on an isolated database passed: 23 API tests, 3 Chromium workflows covering stock controls and purchasing, API/web TypeScript checks and the production build. The manual final-four receipt on PO-TEST-002 remains pending in the pilot log.

### Purchasing alignment and regression review · 28 Nov 2026

Aligned the roadmap, M3 specification and operator guide with the role matrix, the adopted end-of-day count rule and the warehouse deactivation check for outstanding PO quantities. The receiving form now disables posting when all delivery quantities are zero. Chromium verified that entering a positive quantity enables posting and clearing it back to zero disables it again.

On the isolated verification database, all 23 API tests, 11 browser workflows and 9 PostgreSQL integration tests passed. Coverage included repeat partial receipts, count cutoffs, an audit failure during delivery posting, concurrent over-receipt, warehouse closure and the seven-mug transfer and reversal. API and web type checks, the production build, local documentation link and heading checks, and diff whitespace checks passed.

- **Post-close delivery clarification · 28 Nov 2026.** Vendor review supports distinguishing an ordinary count from a declared end-of-day close. Retain the pilot cutoff. Main now uses a documented arrival review for PO deliveries accepted after counting. Owner/Admin verify exclusion from the count before approving stock posting on the actual arrival date. [Receiving after a physical count](m3-purchasing-and-sales.md#receiving-after-a-physical-count)

### Same-day PO arrivals after a count · 28 Nov 2026

Staff can submit an arrival for the same PO and SKU after a same-date physical count. Store the packing slip, actual local arrival time, evidence and line quantities, costs and affected count IDs. Submission adds a PO history event. Owner/Admin approval requires explicit confirmation that the goods arrived after counting and were excluded. The approval transaction records the decision and delivery, posts all movements and updates the outstanding quantities. Rejection records the reason and leaves the order open. A subsequent count or insufficient outstanding quantity blocks approval. Goods already counted need separate reconciliation.

Verified on a populated isolated PostgreSQL database after migration. All 27 API tests, 9 database integration tests and 12 Chromium tests passed. The browser posted six mugs and five notebooks, counted six mugs, submitted the remaining four for review, verified stock stayed at six while pending, then approved and verified ten mugs, five notebooks and a closed order. The suites also exercised duplicate decisions, rejection, Operator permissions, cancellation and newer counts before approval, atomic rollback and the seven-mug transfer and reversal. Type checking and the production web build passed. The local workspace database also received the additive migration. [Walkthrough](../screenshots/README.md#35-review-a-delivery-after-counting)

### Purchasing closeout · 28 Nov 2026

The subsequent local record check confirmed both deliveries on PO-TEST-002 (6 and 4 mugs, zero outstanding). On PO-TEST-001, TEST-SLIP-001 posted 6 mugs, leaving 4 mugs and 5 notebooks outstanding. Main already held 7 mugs of that SKU, giving 13 on hand after receipt.

The targeted isolated rerun passed all 9 purchasing API cases and 3 Chromium workflows. With 4 mugs outstanding, the browser and API rejected a delivery of 6. Competing approvals for the final 4 produced one additional movement. Retrying the winning decision preserved the order history and stock.

The pilot accepted the purchasing slice. Sales reservations, shipments and returns remain planned. A saleable customer return will increase available stock upon physical acceptance. Confirm the destination for damaged goods before enabling returns. See [dependencies for M3 and later milestones](#dependencies-for-m3-and-later-milestones).

### M3 sales fulfillment verification · 28 Nov 2026

Implemented customers, multi-line sales drafts, confirmation with reservation, explicit allocation after replenishment, partial shipments, reasoned partial cancellation and shipment reversal. Each shipment creates an issue per selected line within one database transaction. Movements link to the issue and its sales order. Current inventory includes reserved units and any shortage. Owner/Admin reverse a mistaken shipment on an eligible date. The order reopens the affected quantity and reserves up to the restored stock available under the same lock.

The isolated database passed 33 API tests, 13 Chromium workflows and 9 PostgreSQL integration tests. The sales acceptance run started at seven mugs, reserved five, rejected an outgoing transfer of three, shipped three and cancelled two. It ended with four on hand and four available. The suite covered replay, rollback of an invalid multi-line shipment, simultaneous confirmations, shipment racing with cancellation, replenishment, count shortages, reversals, organization boundaries and revoked Operator access. Purchasing, stand-alone receipts and the seven-mug transfer and reversal regressions passed. Type checks and the production web build passed.

The additive migration ran on the populated local workspace. Before/after record counts and content hashes matched for movements, stock entries, receipts, issues, transfers, purchase orders, purchase lines and audit records. Customer and supplier returns are the next M3 slice. The pilot still needs to choose how to segregate damaged goods. [Sales walkthrough](../screenshots/README.md#36-partial-sales-shipment)

### M3 return handling decision · 28 Nov 2026

Pilot feedback confirmed SO-TEST-001 closed with three mugs shipped and two cancelled. Authorize customer returns against the original shipment and supplier returns against the original purchase receipt. Each warehouse has a logical Returns Hold location. Receipt into hold increases physical on-hand and held stock together. After inspection, release to saleable stock or record a reasoned write-off. Staff may accept inspected goods directly into saleable stock. Warehouse counts include the held units. Refunds and replacement orders are separate commercial actions.

**Implementation and verification · 28 Nov 2026.** Returns are available on the original shipment issue and purchase delivery receipt. Owner/Admin authorizations consume the source line’s remaining return allowance. Cancelling an unused authorization restores that allowance. Physical postings, dispositions and their audit events commit together. Each posting uses a retry key. Pending authorizations block warehouse deactivation. Count-day restrictions also apply to returns.

In the isolated API test, Main started with seven mugs and shipped three. Receiving two into hold brought on-hand to six and left four available. A new order for six reserved four. Releasing one raised available stock to one after reservations. Writing off the other reduced physical stock to five. A separate inspected return increased both physical and available stock by one. The original sales order stayed closed. Supplier dispatch reduced stock and preserved PO fulfillment. Tests covered concurrent authorization, exact retries, excess quantities, count cutoffs, Operator permissions and reversal dependencies.

36 API tests, 13 Chromium tests and 9 database integration tests passed, including the existing seven-mug transfer and reversal. Type checking and the production build passed. The migration ran on both the isolated database and the populated workspace. Before/after counts and hashes matched across eleven historical tables, including 20 stock movements and 66 audit events. [Returns Hold walkthrough](../screenshots/README.md#37-inspect-a-customer-return)

### M3 closeout verification · 28 Nov 2026

The pilot tester confirmed that releasing one returned TEST-MUG-02 at Main made it available for sale. In an isolated workspace, the browser also released one mug and wrote off a second damaged mug from the same shipment. Available stock finished at five. The supplier walkthrough dispatched one previously received mug and verified nine mugs and five notebooks on hand. The production build, TypeScript checks, 36 API tests, 13 browser tests and nine database integration tests passed. [Sales and returns screenshots](../screenshots/README.md#36-partial-sales-shipment)

M5 acceptance should trace a one-unit write-off with a carrying cost of ₹125 to ₹125 of inventory loss using the original M3 entry.

### M4 planning decision · 28 Nov 2026

Approved a native Finance section and dispatch-time invoice preparation, reviewable tax defaults, explicit price basis, localised tax breakdowns, traceable round-off and payment-date cash reporting. The [M4 decision log](m4-finance.md) records the rationale, acceptance cases, milestone dependencies and open pilot settings. This entry recorded design approval. The implementation and verification results follow below.


### M4–M5 dependency clarification · 28 Nov 2026

The earlier plan deferred formal costing to M5 but left the inputs from supplier bills and credits implicit. M4 now retains matched quantities and amounts, tax recoverability, price differences, charge evidence, correction links and dates. M5 consumes those records alongside M1–M3 stock history. The roadmap and report definitions now identify these sources for valuation and margin. This prevents a later calculation from counting a receipt and its supplier bill twice or treating settlement as another cost. The [handoff scenarios](m4-finance.md#m4-evidence-for-m5-valuation-and-margin) are planned acceptance tests. Existing posted stock remains the baseline; the accounting owner’s late-cost and recognition policies remain open.

## M4 Finance verification

Implemented from main at c6e69f7 on 28 November 2026. The existing inventory transaction retains responsibility for fulfillment. Separate Finance postings preserve the issued values, supplier matching evidence and actual payment dates. The [Finance decision log and manual inputs](m4-finance.md#implementation-decisions--28-november-2026), [shipped permissions](permissions.md) and [Finance walkthrough](../screenshots/README.md#finance) record the resulting behaviour.

| Final local check | Result |
|---|---|
| Full M1–M4 API suite | 51 passed. Includes receipt audit, stock controls, seven-mug transfer and reversal, purchasing, reservations, Returns Hold, role checks, tenant boundaries and Finance worked cases. |
| Direct PostgreSQL integration suite | 10 passed. Includes audit failure rollback after writing invoice lines and incrementing the series, safe retry, concurrency, restricted grants, lost registration response and provider-confirmed cancellation using a simulated provider. |
| Browser suite | 16 passed. Three Finance walkthroughs covered dispatch and collection, supplier settlement and cost evidence, and a mixed-rate invoice through failed and successful shipment posting. Seven new screenshots accompany the walkthrough. |
| Static checks | Prisma client generation, API and web TypeScript checks, and Next.js production build succeeded. |
| Populated migration | A dedicated PostgreSQL cluster first preserved all 15 baseline movement rows and 25 audit rows by digest. A second database rehearsed the upgrade from the exact c6e69f7 migration set. All 24 historical business-table digests matched, including 64 sales orders, 27 purchase orders, 76 receipts, 54 issues, 218 movements, eight returns and 1,436 audits. Migrated sales orders retained unknown price basis. |
| Invoice-to-cash trace | The print PDF and issued row both showed ₹525. One ₹200 allocation on the next day left ₹325. Transferring ₹200 produced a negative Cash leg and positive Bank leg with unchanged external flow. Credit and later refund posted separately. |
| GST trace | ₹118 inclusive produced taxable ₹100 plus ₹9 CGST and ₹9 SGST. Exclusive inter-state produced ₹139.24. Tests covered UTGST, zero-rated and exempt codes, authorised changes, rate history, distinct inclusive/exclusive order bases, and whole-rupee round-off and credit. |
| M5 handoff | Ten received at ₹100, four shipped, bills for six and four at ₹105 and a ₹10 price credit. Original ₹1,000, net ₹1,040, difference ₹40, six on hand before and after payment. A separate consolidated bill matched two receipts and retained shared freight allocation. |

### Debugging and retests

- **Stale tax approval.** A token based only on draft input could survive recalculation under changed defaults. The reviewed fingerprint includes the proposed snapshot. Old approvals now fail after a refresh. The mixed-rate regression posts only the reviewed version.
- **Paise boundary.** An exclusive ₹0.0555 line displays a ₹0.06 base. Computing GST against the unrounded extension lost one paise on each 9% component. The calculator now uses the posted exclusive base. The mixed document printed taxable ₹118.06, tax ₹5.92 and due ₹123.98. PostgreSQL and the registration projection both returned ₹123.98. Both acceptance PDFs were rendered and their totals extracted.
- **Failed dispatch.** A same-date count rejected the first shipment after issuance. A savepoint discards attempted stock writes while retaining the failure reason on the invoice. Retrying with the actual next-day date kept the number. The two-line case produced exactly two issue movements. The invoice audit contained one draft, one issuance, one failure and one successful dispatch.
- **Registration setup and retry.** Registered addresses belong in the jurisdiction profile. The save path now maps scalar seller fields explicitly, and an API test saves the complete address. Repeated integration runs exposed a reused mock IRN colliding with the uniqueness constraint. Each independent simulated response now has a distinct IRN. The lost-response scenario still reuses the same IRN for reconciliation, retrieves the signed QR and records one issuance.
- **Browser verification.** The supplier selector test now uses its accessible combobox name. The print test waits for completed issuance before fetching the registration projection; the draft preview legitimately shows the same amount. The final browser run passed both cases. A transient gateway error during local API hot reload cleared on restart; the final API run completed against the ready server.

**Live handoff.** Owner and Admin refund authority is approved. Production tax registration, supply scope, transport documentation, provider authorisation, series, cutover, pricing defaults, commercial rounding, opening balances and supplier variance policy still need pilot sign-off. Neither the government sandbox nor a live IRP received an acceptance-test invoice. M5 valuation and COGS policies remain with the accounting owner.

### Customer-facing invoice follow-up · 28 November 2026

Adopt the [invoice presentation decision](m4-finance.md#customer-facing-invoice-presentation) for the pilot. The shared screen and print view now identifies both parties, labels the invoice date and order, highlights test copies and prints the immutable invoice total. Three Finance browser walkthroughs passed after the presentation change. The two generated PDFs showed INR 525.00 and INR 123.98. The dedicated PDF download has since shipped. Payment terms, due dates and remittance instructions await Finance confirmation.

### Customer receipt entry · 28 November 2026

During the Mimi ltd walkthrough, the receipt reference field contained the invoice number already shown under “Allocate payment”. Customer receipts now label the fields “Receipt reference” and “Payment received on”. Each allocation shows the organisation currency and previews the remaining balance after posting. Acceptance example: entering INR 200 against a posted INR 525 invoice previews INR 325 remaining. Saving the draft keeps the posted balance at INR 525 until the receipt is posted.

### Invoice detail readability · 28 November 2026

The Mimi walkthrough showed that users missed the outstanding balance across the page from the invoice total and adjacent source links read as one reference. The screen now groups the two amounts, places each source link on a separate row, shows the shipment reference and labels invoice creation, issuance and dispatch in the posting history. Print continues to use the issued total. TypeScript checks and all three Finance browser walkthroughs passed.

### Related documents on invoices

The invoice groups the sales order and receipt links under “Related documents”. Posting history lists events chronologically. Each posted receipt link shows the amount applied to this invoice in the invoice currency. For the Mimi walkthrough, the link should show ₹200 applied, explaining how the ₹525 invoice reached ₹325 outstanding. For a receipt split across invoices, each invoice should show its own allocation.

### Cash Flow date-range recovery · 28 November 2026

A reversed range correctly triggered validation but hid both date inputs because their panel depended on a successful report response. The filters now remain editable during loading and validation. The browser regression enters a reversed range, corrects it to a single day, and opens that day's receipt. All three Finance browser walkthroughs and the TypeScript checks passed.

### Proposed pilot controls for approvals and reconciliation

The ₹200 transfer walkthrough verified that the two account entries balance. For live use, Finance also needs to know who authorised the entry and what evidence confirms the money moved. This initial proposal led to the adopted defaults recorded below. At that checkpoint, Operators could draft and Owners or Admins could post their own drafts. The staffed approval rule below now applies.

- **Approval.** Support sole-owner self-posting and an organisation policy requiring a different authorised person to approve selected transactions. Start the policy discussion with refunds and supplier payments. Record the preparer, approver, decision and time. Where independent approval applies, check it before posting the reviewed transaction.
- **Reconciliation.** Show a transfer as posted when its account entries are recorded. Let a reviewer match the bank entry to the statement and check the corresponding cash record, then mark the transfer reconciled with the evidence reference, reviewer and time. Acceptance case: reconciling a ₹200 cash deposit links the evidence to the existing transfer exactly once and creates zero additional cash movements.
- **Pilot decisions.** Agree which transactions and amounts require independent approval, who may approve or reconcile them, and what evidence is sufficient. Schedule implementation after those choices are approved.

**Original scheduling note · 28 November 2026.** Start the M4 transfer preview now. Schedule approval enforcement after the transaction and approver policy is signed off, and evidence matching after the reviewer and evidence rules are agreed. M5 may proceed in parallel using posted cost evidence. M8 verifies the configured controls before live release. [Implementation readiness and manual pilot results](m4-finance.md#planned-finance-controls)

**Screenshot verification before push.** The isolated regression run passed 51 API, 10 database and 16 browser tests. Separate browser runs for dispatch and collection, supplier matching and settlement, and mixed-rate dispatch retry each passed in a fresh test organisation. Eight Finance screenshots were captured and reviewed, including the invoice after its ₹200 receipt. TypeScript checks passed. [Finance walkthrough](../screenshots/README.md#finance)

### Decision log · Roles and approvals · 28 November 2026

Adopt the visual options approach for organisation access. The Owner can assign broad Admin access or create a named, narrower role. Build the shared role definitions, member assignment and effective-access preview in the organisation layer that supports M2 staffing. M4 owns payment approval conditions, transfer review and evidence matching. The transfer preview can proceed independently. Deliver the shared editor before configurable Finance approval enforcement, then add JSON export and import for portability. Use one policy model across all surfaces. [Permissions design and acceptance](permissions.md#planned-roles--approvals-workspace) · [Finance defaults](m4-finance.md#adopted-pilot-approval-defaults)

This decision settles the earlier open choices about covered transactions, initial thresholds, eligible reviewers and evidence for cash deposits. M3 continues to own stock and returns. M5 can proceed with posted cost evidence. M6 reads posting and reconciliation status from M4. M7 imports must respect the same permissions and rules. M8 verifies existing member access after migration, the named pilot reviewers, both approval modes, and restoration of policies and audit history. The current runtime and permission matrix continue to describe the delivered core.

### Database workflow and checkpoints

Use this map to trace a business action to its posted records. The [Prisma schema](../apps/api/prisma/schema.prisma) defines fields and relations. The [migration history](../apps/api/prisma/migrations) also defines database controls such as uniqueness of posted cash references. Look up documents by organisation and internal ID. The visible receipt reference and invoice number can have the same text.

| Business action | Database path | Verification |
|---|---|---|
| Identify staff and items | `User` → `Member` → `Organization`; `Warehouse`, `Product` and `Sku` identify operating records. | Resolve the actor’s current membership before writing. Follow `Audit` for actor, action, target and recording time. |
| Receive a purchase | `PurchaseOrder` and `PurchaseLine` → `Delivery` and `PurchaseReceipt` → `Receipt` → `Movement`. | A delivery increases stock once. A later supplier bill matches the receipt quantity and retains its original cost. |
| Issue an invoice and dispatch goods | `SalesOrder` and `SalesLine` supply the billing input. `FinanceProfile` and `TaxCode` supply the tax proposal. Issuance freezes the number and amounts on `FinanceDocument` and line detail on `FinancePortion`. Dispatch links the invoice to `Shipment`; follow `ShipmentLine` to `Issue` and its `Movement`. | Three mugs at ₹175 create one ₹525 receivable. Stock falls by three only when the shipment posts. Trace issuance and dispatch as separate audit events. |
| Record a receipt or supplier payment | The payment is a `FinanceDocument`. Its `FinancePortion` rows allocate amounts to source invoices or bills; signed `CashEntry` rows record the account impact. | A ₹200 customer receipt leaves ₹325 outstanding on the ₹525 invoice. Cash Flow uses the effective payment date. Resolve portion source IDs according to document kind within the organisation. |
| Transfer, correct or return | A Finance transfer owns two opposite `CashEntry` rows. A warehouse `Transfer` owns stock `Movement` rows. A financial credit links to its source; `GoodsReturn` and related stock entries capture physical returns. | A ₹200 cash transfer adds zero external flow. A credit changes the party balance. A later refund has its own dated cash entry. |
| Trace supplier cost for M5 | Follow matched bill and credit portions to the receipt and their stored evidence. | Receiving ten at ₹100 and subsequently matching ₹1,040 net gives a ₹40 difference. Paying or reconciling the bill adds no inventory cost. |
| Assign or revise access | `Member.accessRoleId` links to the organisation’s `AccessRole`. Built-in memberships use `Member.role`. `Organization` stores the sole-owner rule and optional transfer threshold. | The server checks the current grants on each request. See Roles & approvals → Change history for dated changes. |
| Approve and post a payment | `FinanceReview` records the reviewer, decision and reviewed fingerprint for the draft. `Audit` retains decisions and revisions. Posting rechecks membership, eligibility and the document version. | An Operator can prepare a refund. A different eligible Owner/Admin approves it. Posting creates the cash entries once. |
| Match a deposit | `CashMatch` references the posted Finance document and stores both evidence references, reviewer, timestamp and revision. | A mismatch is recorded in the audit history. A corrected match requires a reason. Cash Flow continues to use the original payment date. |

**Dependencies.** See the [milestone ownership map](#finance-controls-milestone-map). Keep each workflow row current when its schema or posting logic changes.

**Release and recovery workflow.** Before a live migration, record the verified Git commit or tag, environment, applied migration IDs, backup identifier and UTC recovery time in the release log. Store backup contents and credentials in restricted storage. Restore into an isolated database and check the schema, organisation boundaries, audit history, stock quantities, invoice allocations and cash balances using the matching application version. Record the result and operator before live rollout. For a posting mistake, use the relevant linked business correction. For a release fault, check code/schema compatibility and account for later valid transactions before selecting a code rollback, forward fix or database recovery. The earlier populated migration rehearsals are recorded in the [verification log](#m4-finance-verification); production backup setup and restore sign-off remain M8 work.

**Transfer review delivered locally.** The first Finance controls slice now previews the two accounts at entry and shows the complete transfer direction before posting. Both directions passed the browser regression. The implementation record below covers the subsequent organisation roles workspace. [Verification record](m4-finance.md#transfer-review-implementation)

### M4 staffed controls verification

**Decision, 28 November 2026.** Use the visual permission editor in the organisation workspace. M4 enforces the approved staffed payment rules and records reconciliation against the original posting. This gives Finance a traceable distinction between who entered a transaction, who approved it and who checked the evidence. JSON portability remains a follow-up. M5 consumes the existing receipt, bill and credit evidence. M6 can read the reconciliation status for reporting. M8 owns live settings, reviewer designation and recovery sign-off.

| Isolated check | Result |
|---|---|
| Full M1–M4 regression | 52 API, 10 direct database and 17 browser tests passed. TypeScript checks and production build passed. |
| Staffed payment control | Rejection and revision, stale approval, changing an amount back to its original value, a preparer promoted to Admin, approver revocation, cross-organisation requests and concurrent posting exercised. Two simultaneous successful posts returned the same two transfer entries. |
| Reconciliation | Mismatched amount returned a conflict and left an audit event. Matching twice returned the existing match. Correction required a reason. Compared Cash Flow before and after matching and correcting the evidence. |
| Populated migration | Rehearsed both new migrations on a clone of the earlier test database with a historical cash receipt. Compared row digests for 75 memberships, 1 finance document, 1 cash entry, 1,436 audit events, 64 sales orders, 8 returns and 218 movements. All matched. Historical memberships kept their presets and the receipt had no invented evidence match. |
| Independent screenshot and PDF verification | Four fresh-organisation browser walkthroughs passed separately. Reviewed the access, approval and reconciliation screenshots. Issued and post-payment one-page PDFs had identical extracted text and a ₹525 invoice total. The screen showed ₹325 outstanding and the payment-date report recorded ₹200. The mixed-rate PDF showed ₹118.06 taxable, ₹5.92 tax and ₹123.98 total. |

**Debugging record.** The first API run caught two tests attempting to post staffed payments without the newly required review. Both requests returned a conflict. The tests now verify that refusal and continue through independent approval. The review implementation ties the decision to the draft version so restoring a previously entered amount cannot revive an earlier approval. The browser walkthrough initially selected both Members controls. Scoping the selector to the main content fixed the test. Full retest results appear above.

The manual inputs are in the [staffed workflow](m4-finance.md#staffed-controls-walkthrough) and the [Finance walkthrough screenshots](../screenshots/README.md#finance). Live GST settings, real IRP acceptance and production recovery remain open.

### Decision log · Finance settings and enforcement · 28 November 2026

The Owner confirmed the M4 approach delivered in `2fa97ce`. Each organisation chooses its staff and commercial settings. The API enforces posting rules consistently, and Finance records who verified the supporting evidence.

| Responsibility | Adopted rule and record |
|---|---|
| Owner chooses policy | Assign named roles, set an optional transfer review threshold and enable or disable sole-owner posting. Role definitions, assignments and approval policy changes appear in Roles & approvals → Change history. |
| PQERP enforces posting | Staffed refunds and supplier payments require a different Owner or Admin to approve the current draft. Neither role has a final-approval bypass. Revising a payment requires fresh approval. Posting history identifies the reviewer or records use of the sole-owner exception. Retries post once and internal transfers contribute zero external cash flow. |
| Finance verifies movement | The reviewer checks the underlying bank statement and cash slip for a deposit. PQERP checks the supplied references and signed amount, and records the match, reviewer, time and subsequent corrections. Manual reconciliation relies on the reviewer having examined the evidence. |
| Business and provider confirm live invoicing | Finance prepares accountant-confirmed settings. The Owner signs off on live activation, series and cutover. Where e-invoicing applies, the authorised IRP issues the registration response. Local verification and an Owner’s approval alone cannot establish live registration. Actual provider acceptance remains a pilot checkpoint. |

Zoho Books documents an Admin final-approval override. PQERP retains independent review for staffed refunds and supplier payments because a single preparer with posting privileges could otherwise release the money alone. Configurable transfer thresholds let the Owner choose which deposits warrant a second review. [Zoho approval hierarchy](https://www.zoho.com/in/books/kb/transaction-approval/configure-multi-level-approval.html) · [SAP supplier invoice workflows](https://help.sap.com/docs/SAP_S4HANA_CLOUD/0e602d466b99490187fcbb30d1dc897c/9bd9a6b4124446a5b31ddfecbff07508.html) · [Zoho IRP setup](https://www.zoho.com/in/books/help/e-invoicing/set-up.html)

### Decision log · Receipt allocation and invoice download

Finance keeps payment terms, due dates and remittance instructions pending confirmation. The issued invoice download uses the stored invoice number, parties, quantities, prices, taxes, rounding, original total and available registration response. The download runs in the browser without opening print settings. Existing posting permissions and database records support the changes.

In an isolated organisation, a ₹200 receipt against ₹525 previewed ₹325 remaining. After saving the draft the API still reported ₹525. Posting produced ₹325 outstanding and a linked ₹200 allocation. A second receipt split ₹80.05 and ₹19.95 across two invoices. Each showed its own allocation and balance. The separate screenshot walkthrough and extracted, rendered PDFs confirmed an issued total of ₹525 after payment and a mixed-rate total of ₹123.98, including ₹5.92 tax. See the [receipt preview](../screenshots/README.md#50-preview-a-customer-receipt).

Final regression run on the isolated M4 database passed 52 API tests, 10 database integration tests and 17 browser tests. The production build and TypeScript checks passed. Three Finance walkthroughs also passed in a separate screenshot run.

### Debugging log · One-paise payment entry · 28 November 2026

On an isolated invoice with ₹244.95 outstanding, typing `.01` in the customer receipt form produced no preview. The browser accepted the shorthand, the preview parser required a leading digit, and the submit handler passed the raw string to the API, whose decimal format also requires a leading digit. The form now uses the same allocation normalization for preview and submission. It accepts `.01` as `0.01` and gives a validation message for unsupported notation.

The browser regression failed on the missing preview before the fix and passed afterward. Receipt **RCPT-PAISE** previewed and posted ₹244.94 outstanding. The document API returned a ₹0.01 allocation and draft-created and posted events. The payment-day cash report returned ₹0.01 inflow. A direct database join showed ₹0.01 applied to **TEST-MUG-000001**, one ₹0.01 Cash entry and one posting event. The downloaded paid and mixed-rate PDFs still showed their issued totals of ₹525.00 and ₹123.98.

Full isolated regression results were 52 API, 10 database and 17 browser tests passed. TypeScript checks passed.

### Roles & approvals readability

The pilot Owner screen showed four visually identical section controls, a disabled full-width Owner selector and a disclosure without a visible indicator. Added selected-section and sidebar states, a read-only Owner badge, member identification and a disclosure chevron. The isolated browser walkthrough verified keyboard expansion and a 390-pixel layout, then assigned a named role, approved a transfer and matched its evidence. TypeScript checks passed.

### M5 planning decision · 29 November 2026

Use FIFO and perpetual moving weighted average for side-by-side management reporting on interchangeable purchased goods. Exclude LIFO from the pilot. Finance owns the choice of official method and its effective date. M5 derives cost from posted M1–M4 evidence. Warehouse transfers preserve total cost, supplier adjustments can change cost after a sale, and cash settlement and reconciliation have no valuation effect. The [M5 plan](m5-inventory-valuation.md) records the accounting references, product comparisons, dependencies and proposed acceptance cases. The [implementation and verification log](#m5-implementation-and-verification--29-november-2026) records delivery.

### Decision log · M5 late supplier costs · 29 November 2026

Selected [Option 2 with a Finance close preview](m5-inventory-valuation.md#approved-late-cost-policy-option-2) for both FIFO and moving weighted average. Carry the incremental cost of matched bills, credits and charges through to remaining stock, sales COGS or losses. Preserve signed-off periods and recognise their differences in the next open valuation period. Record provisional and missing costs separately. This settles the management policy left open in the 28 November M4 handoff. Statutory treatment remains with Finance. The [shipped report](m5-inventory-valuation.md#shipped-management-report--29-november-2026) documents the implementation and policy boundaries.

### M5 implementation and verification · 29 November 2026

Implemented the approved Option 2 comparison from f85eca4. Finance can review both methods, trace each supplier cost portion through affected movements, inspect inventory by SKU, export and sign a valuation. The three additive migrations create the close snapshot, record posting order for new movements and backfill the adjustment ledger. The isolated populated migration produced 13 unique adjustment rows from 13 eligible historical portions.

| Verification | Result |
|---|---|
| API | 62 passed, including all six M5 acceptance cases and the existing M1–M4 stock, sales, returns, supplier matching, approvals and settlement regressions. Both the open and closed partial-bill fixtures paid and reconciled the supplier balance. |
| PostgreSQL integration | 11 passed. A legacy opening with null cost at an inactive warehouse identified its original entry and blocked close. Concurrent close retries returned the same snapshot. The concurrency assertion ran through the API. |
| Chromium | 19 workflows passed, including the existing uncommitted M4 browser work. Finance signed with provisional cost, opened a late bill and receipt, traced and exported the result, and saw a missing-cost close disabled. An Operator had neither navigation nor export access. |
| Independent checks | SQL joined the original receipt, issue and supplier adjustments and independently calculated ₹624 and ₹416. Reading the signed rows confirmed November ₹600/₹400 and December +₹24/+₹16. Visually inspected the rendered December comparison. |
| Build | API and web TypeScript checks and the Next.js production build passed. |

**Debugging.** The installed Chromium executable differed from Playwright's default revision. The rerun used the repository's supported executable override. A navigation regression matched two controls containing Inventory. Naming the Finance destination **Valuation & margin** restored the existing Inventory selector. The first M5 browser fixture attempted direct entry of a customer shipment, which M3 reserves for linked sales. The corrected fixture issued and dispatched a native invoice. A mixed-price receipt reversal check verifies that removing the second receipt restores the first receipt's carrying cost under both methods.

**Release status.** Verification used disposable organisations on an isolated database. Production migration, production-scale timings, restoration and Finance policy adoption remain outstanding. The M7 import service is outside this release. Retry coverage uses the existing idempotent document and delivery APIs.

The [pilot follow-up and subsequent verification](change-notes.md) record the later UI checks and costing fixes. See the [database workflow map](database-workflows.md) for the underlying records.

## M6 implementation and verification · 29 November 2026

Reports now provides Operations and Finance views with source-linked tables, filters, stock and cash trends and selected JSON exports. The isolated acceptance run verified the one-unit low-stock warning at Main, a first-dispatch result of 1/2 (50%), ₹325 outstanding after collection, zero external flow from a transfer, and one +₹24/+₹16 reconciliation per valuation method. All 68 API, 12 PostgreSQL and 20 Chromium tests passed, plus both TypeScript checks and the production build. The [M6 acceptance record and walkthrough](m6-dashboards-and-analysis.md#implementation-and-acceptance--29-november-2026) includes grant revocation, legacy exclusions and release dependencies. At M6 close, M7 integration and M8 volume and recovery testing were still ahead.

## M8 isolated rehearsal verification · 30 November 2026

The Fieldstone WooCommerce rehearsal at Main passed on application revision `c025937`. All 100 source IDs reconciled after recovery and pause/resume. The live merchant, deployment checks and owner’s release decision remain pending. [Full results and outstanding live decisions](m8-acceptance.md)
