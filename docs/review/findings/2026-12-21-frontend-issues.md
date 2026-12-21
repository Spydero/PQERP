# Frontend issues · 21 December 2026

All three issues remain open. They reproduced with Node.js 24.22.2 and 24.24.0 serving the same build. The [verification report](../2026-12-21-node24-verification.md) records the environment, base revision `490eb26` and prototype results. Proposed fixes were tested in a disposable copy only.

| ID | Suggested priority | Issue | Status |
|---|---|---|---|
| UI-01 | High | [Low-stock table omits a shortage](#ui-01-low-stock-table-omits-a-shortage) | Open |
| UI-02 | Medium | [Incomplete responses break five screens](#ui-02-incomplete-responses-break-five-screens) | Open |
| UI-03 | Low | [Invoice series accepts invalid input](#ui-03-invoice-series-accepts-invalid-input) | Open |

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

**Proposed fix.** Validate the expected response shape before rendering. Keep navigation available, identify the affected panel and offer a retry. Purchasing still needs a dedicated list retry control.

**Close when** automated tests cover each screen with incomplete data, an explicit error and recovery. Verify that missing data never appears as zero stock, an empty list or a zero balance. Valid empty lists should still render normally.

## UI-03 Invoice series accepts invalid input

**Reproduce.** Open Billing → Invoicing setup in Chromium. Check the Invoice series field with `A-12`, `lower`, `12!` and `ABCDEFGHIJK`.

**Observed.** Chromium reported an invalid pattern and accepted all four values in the browser. The backend rejected the last three with HTTP 422 and preserved `A-12`. No invalid value was saved.

**Proposed fix.** Escape the hyphen in the [invoice series input](../../../apps/web/src/views/finance/Setup.tsx) so it enforces the [API rule](../../../apps/api/src/modules/finance/input.ts) of 1–10 uppercase letters, digits or hyphens.

**Close when** browser tests accept valid examples including a hyphen, block invalid submissions before sending a request and show no pattern error in the console. Confirm the API still rejects invalid values.

## Resolution history

When closing an issue, update its row and record the date, fix revision, regression test, environment, result and any remaining limitations here.
