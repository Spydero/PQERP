# Frontend issues · 21 December 2026

**Fixed and verified locally on 21 December 2026.** See the [resolution history](#resolution-history). The original issues reproduced with Node.js 24.22.2 and 24.24.0 serving the same build. The [verification report](../2026-12-21-node24-verification.md) records the environment, base revision `490eb26` and prototype results. The observations and proposed fixes below describe the original investigation.

| ID | Suggested priority | Issue | Status |
|---|---|---|---|
| UI-01 | High | [Low-stock table omits a shortage](#ui-01-low-stock-table-omits-a-shortage) | Verified locally and in CI |
| UI-02 | Medium | [Incomplete responses break five screens](#ui-02-incomplete-responses-break-five-screens) | Verified locally and in CI |
| UI-03 | Low | [Invoice series accepts invalid input](#ui-03-invoice-series-accepts-invalid-input) | Verified locally and in CI |

## UI-01 Low-stock table omits a shortage

A user reviewing replenishment needs can miss an item even after the minimum has been saved.

**Reproduce**

1. Use the [Reports fixture](../../../tests/reports.spec.ts) with two available units of CUP at Main. Delay the minimum update by 350 ms and hold the real Below minimum responses for 900 ms after fetching them.
2. Save a minimum of 3. Immediately switch to Below minimum, select Main and search for CUP.
3. After 2.4 seconds, compare the table with the summary and a fresh filtered request to `/api/inventory/reports/below-minimum`.

**Observed.** The summary and fresh request showed one match. The table showed none in both attempts on each runtime. The test in the local upgrade checkout waits for the editor to close and misses this ordering.

**Workaround.** Wait for the editor to close before switching reports. Refresh if the table disagrees with the summary.

**Proposed fix.** Cancel pending stock-position and below-minimum reads for the affected organisation before refreshing them after a successful write. See [query handling](../../../apps/web/src/lib/api.ts).

**Close when** a separate regression test controls response ordering and confirms that the filtered table shows CUP with a shortfall of 1 without a manual refresh. Check that the summary and export agree for the fixture. Keep the normal save test.

## UI-02 Incomplete responses break five screens

**Reproduce.** In an isolated browser test, return HTTP 200 with `{}` for one read below, then open its screen. Repeat with HTTP 503 and finally with a valid response.

| Screen | Endpoint | Expected data |
|---|---|---|
| Inventory | `/api/inventory/stock` | Numeric on-hand quantity and movement list |
| Reports | `/api/inventory/reports/position` | Rows and totals |
| Billing | `/api/finance/documents` | Document list |
| Sales | `/api/sales/orders` | Sales order list |
| Purchasing | `/api/purchasing/orders` | Purchase order list |

**Observed.** All five screens showed a page-level failure for the simulated incomplete response. Each handled an explicit 503 with an error message. Normal API traffic did not produce the malformed payload.

**Proposed fix.** Validate the expected response shape before rendering. Keep navigation available, identify the affected panel and offer a retry. Add a dedicated list retry control to Purchasing.

**Close when** automated tests cover each screen with incomplete data, an explicit error and recovery. Verify that missing data never appears as zero stock, an empty list or a zero balance. Valid empty lists should still render normally.

## UI-03 Invoice series accepts invalid input

**Reproduce.** Open Billing → Invoicing setup in Chromium. Check the Invoice series field with `A-12`, `lower`, `12!` and `ABCDEFGHIJK`.

**Observed.** Chromium reported an invalid pattern and accepted all four values in the browser. The backend rejected the last three with HTTP 422 and preserved `A-12`. No invalid value was saved.

**Proposed fix.** Escape the hyphen in the [invoice series input](../../../apps/web/src/views/finance/Setup.tsx) so it enforces the [API rule](../../../apps/api/src/modules/finance/models/input.ts) of 1–10 uppercase letters, digits or hyphens.

**Close when** browser tests accept valid examples including a hyphen, block invalid submissions before sending a request and show no pattern error in the console. Confirm the API still rejects invalid values.

## Resolution history

### 21 December 2026 · Local acceptance

Verified on `fac0f62` with the local Node 24 upgrade and these uncommitted changes. Git file revisions identify the tested code. The [seven browser regressions](../../../tests/frontend-recovery.spec.ts) are in blob `9c8ee1b`.

| Issue | Change | Acceptance evidence |
|---|---|---|
| UI-01 | [Query handling](../../../apps/web/src/lib/api.ts) (`830805f`) cancels pending stock-position and below-minimum reads for the current organisation after the minimum saves and before refreshing. | The test holds the write until the filtered request captures zero rows. It then delivers that stale reply after the summary updates. The table and export both show CUP with a shortfall of 1. The separate normal-save test still passes. |
| UI-02 | The same query handler validates required response fields before caching them. [Purchasing](../../../apps/web/src/views/purchasing/Purchasing.tsx) (`e6274fe`) adds a list error and retry button. | All five panels recovered from an empty object, partial data and a 503 followed by a real response. Navigation stayed available. Valid empty lists displayed normally. No page exceptions occurred. |
| UI-03 | [Invoice setup](../../../apps/web/src/views/finance/Setup.tsx) (`298246b`) escapes the literal hyphen in the HTML pattern. | Chromium blocked all three invalid examples without sending a write. Independent API submissions returned 422. The valid series `A-12` saved once without a pattern error. |

The original build reproduced all three findings. The fixed production build and TypeScript checks passed on macOS arm64 with Node 24.24.0, npm 11.21.3, Python 3.13, PostgreSQL 18 and Chromium. Existing migrations and runtime grants were applied to a fresh disposable database. All 36 Node, 84 HTTP and 37 browser tests passed. Three additional rounds of the seven targeted cases passed (21/21).

The validation covers the fields needed by these views. This run did not cover every possible malformed payload, other browser engines, hosted CI or production. No API, database, grant or posting changes were made. The [M8 release hold](../../m8-acceptance.md) continues.

### 21 December 2026 · UI-02 refresh follow-up

After an initial empty result, returning to Sales, Billing or Cash & Bank during a simulated 503 showed both an error and an outdated empty message or zero count. Inventory, Reports and Purchasing already handled this case. Sales now marks previously loaded orders during a failed refresh. Finance suppresses empty balance and reconciliation messages while refreshing or after failure and rejects document rows missing the effective date.

Verified on `fac0f62` plus local changes. Tested Git file revisions were `4e5df5d` for query checks, `05f2193` for Finance, `edf88c2` for Sales and `55483f0` for the [14 browser cases](../../../tests/frontend-recovery.spec.ts). The seven additional cases cover refresh failure and retry on six screens plus initial failure recovery on Cash & Bank.

The clean macOS arm64 run used Node 24.24.0, npm 11.21.3, PostgreSQL 18, Python 3.13 and Chromium. Production build, type checks, 36 Node tests, 84 HTTP tests and 44 browser tests passed. The 14 targeted cases also passed at 390 × 844. A separate populated Sales check retained the first order with a warning and retrieved a second order on retry. Hosted CI, other browsers and production remain unverified.

### Hosted acceptance

On 21 December 2026, [PR #16 verification](../../node24-upgrade-log.md#hosted-verification) passed on `d580fc7`, including all 14 frontend regression cases. Other browser engines and production remain unverified.
