# M11 changes · 7 December 2026

[Implementation 1a6a881](https://github.com/Spydero/PQERP/commit/1a6a881fad9a69d4914165fac5dcdc3cf9ae3b26) is on `codex/m11`. The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge. See the [verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record) for manual gaps. See the separate [fix log](m11-fixes.md) and [approved decisions](m11-replenishment-and-procurement-planning.md#approved-buying-rules).

## What buyers can do

| Workspace | Implemented behaviour |
|---|---|
| Overview | Filter by warehouse and selected SKU. Open counts or warehouse bars for minimum warnings, immediate shortages, replenishment requirements and deliveries still due. Categories can overlap. |
| Planning | Inspect available stock, unreserved demand, confirmed incoming, planning balance, purchase coverage and source records. Compare other warehouses’ availability and demand before deciding whether to transfer. |
| Policies | Configure each SKU independently at each warehouse. Start disabled. Choose demand only, reorder to target or a fixed batch. Set a preferred supplier per location and supplier/SKU purchase constraints across locations. |
| Procurement | Review existing drafts, choose suppliers, adjust quantities and inspect supplier totals. Enter prices and references manually. Create ordinary Purchasing drafts grouped by supplier and destination. |
| History | Trace policy and supplier changes and reviewed purchases. Retain the evidence, buyer choices and linked drafts even when current stock changes. |

## Quantity and review rules

- Available stock excludes held and reserved units. A count below reservations leaves negative availability visible. See the [18 December checks](m11-replenishment-and-procurement-planning.md#verification-and-release-record). Immediate shortage measures uncovered demand today. Planning adds outstanding confirmed supply after subtracting unreserved demand. Reservations are counted once. The existing inventory warning minimum remains independent.
- The reorder trigger is strictly below the configured level. Target buying fills the gap. Fixed buying suggests one batch and shows any uncovered shortage.
- Open drafts remain separate from confirmed incoming. Review overlap explicitly. For target buying, prefill the remaining gap even if drafts would clear the trigger. Show excess coverage. Raise a positive gap to the supplier minimum, then round up to the order multiple. Record a reason for deviations.
- **Awaiting delivery** was added during review. Count a location while confirmed units remain due, including partial deliveries. Received or cancelled units leave incoming. In the owner example East had 66 available and 37 due, Main had 51 available and 49 due. Both required zero additional purchases.

## Implementation and safeguards

- Organisation-scoped planning requires inventory, sales and purchasing view rights together. Policy and supplier edits also require stock control. Conversion also requires purchase draft rights. See [permissions](permissions.md).
- Two additive migrations support planning configuration and procurement evidence. The authenticated replenishment report routes provide current rows, history, policy and supplier updates and draft conversion. See the [database map](database-workflows.md#m11-replenishment) and [deployment grants](../README.md#m11-replenishment).
- Recheck evidence at submission and coordinate with manual Purchasing writes. Buyers reduce groups over 50 lines. All groups succeed together or roll back. Unchanged retries reuse the request ID. After an uncertain response check History before starting again. Reloading loses unsaved worksheet edits.
- Draft creation leaves inventory, accounting, confirmation and approval rules intact. Transfers remain manual. No lead times, forecasts, automatic ordering or Finance drafts were introduced.

## Evidence and remaining work

The [verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record) separates owner observations from automated checks. During development 13 calculation tests, 15 selected PostgreSQL tests, both type checks and the production build passed. All 30 browser cases passed after the final UI edit. The [walkthrough](../screenshots/README.md#m11-replenishment) uses synthetic data.

Owner review still includes MUG overlap and override handling, draft history and mobile review. Deployment checks include grants, populated upgrade and restore, scale and mixed versions. The M8 production hold remains separate.

## Follow-up test coverage · 7 December 2026

Added [nine Python API cases](../tests/test_replenishment.py) after the implementation commit. They reuse the existing pytest dependencies and synthetic fixtures. See the [scenario list and run instructions](m11-replenishment-and-procurement-planning.md#python-api-regression-coverage). No runtime or schema change.
