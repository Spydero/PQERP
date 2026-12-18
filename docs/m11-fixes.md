# M11 fixes · 7 December 2026

Implemented in [1a6a881](https://github.com/Spydero/PQERP/commit/1a6a881fad9a69d4914165fac5dcdc3cf9ae3b26) on `codex/m11`. The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge. See the [verification record](m11-replenishment-and-procurement-planning.md#verification-and-release-record) for manual gaps. See [feature changes](m11-changes.md) for the buying rules and [original UI observations](other_ui_issues.md).

## Problems encountered and resolutions

| Observation | Resolution |
|---|---|
| Draft receipt actions touched vertically | Added 16 pixels above cancellation. Kept the confirmation, reason and Keep draft flow. [Desktop and narrow examples](../screenshots/README.md#07-save-the-receipt-draft). |
| Internal milestone terminology appeared in stock warnings | Replaced “Below M6 minimum” with “Below minimum stock” across cards, bars and the Planning filter. |
| Purchase count was difficult to interpret | Renamed it “Items requiring replenishment”. Explained that existing drafts may already cover a requirement. |
| Typing one letter changed totals without identifying the matched item | Typing now searches suggestions only. Case-insensitive partial matching ranks exact codes first, followed by prefixes, other code matches and product names. Select by click or keyboard to apply one SKU across Overview, Planning and Policies. Escape dismisses suggestions. All SKUs resets the filter. |
| Active selection was easy to miss and could repeat the same name | Highlight the applied selection. Show matching code and name once, retaining both when distinct. |
| Zero to buy obscured outstanding deliveries | Added the separate Awaiting delivery count, warehouse bars, filter and units due. This visibility improvement leaves buying arithmetic unchanged. |
| Disabled rows showed “Required — each” | Omit the quantity when planning is disabled. Preserve a calculated zero for active policies. |
| Expandable rows looked static | Added directional arrows that rotate when expanded. Native keyboard interaction remains available. |
| One SKU at two warehouses looked like two products or units | Label overview totals as SKU and warehouse pairs. |
| Explanatory text crowded the chart | Keep “Select a bar to view the matching items.” visible. Move the rules into the initially collapsed How counts work section. |
| Narrow filters and purchase references needed spacing adjustments | Adjusted responsive layout and refreshed desktop and narrow walkthrough captures. |

## Verification

The browser test for a labelled selector was corrected to use its accessible combobox role. Receipt checks measured spacing at 1280 and 320 pixels and exercised Keep draft. Planning checks covered selection, reset, disabled versus zero, keyboard expansion, delivery clearance and narrow layouts. The final full browser run passed all 30 cases. Build and type checks passed.

See the [current screenshots](../screenshots/README.md#m11-replenishment) and [acceptance record](m11-replenishment-and-procurement-planning.md#verification-and-release-record). Physical device testing and owner sign-off remain open. Earlier dated observations describe their original builds.

## Follow-up test correction · 7 December 2026

During Python regression verification, the existing [sales fulfilment test](../tests/test_reports.py) intermittently inspected the second order line because it selected the first returned row. The report exposes the order line position. The test now checks both positions and their individual outstanding, shipped and cancelled quantities irrespective of display order. The focused rerun passed. No report calculation or sorting changed.

## 18 December 2026 · Replenishment review

[Both reported failures](review/2026-12-16-replenishment.md) were reproduced on `5c2c549`. Revision `a199b17` keeps a count deficit visible across Planning and Procurement and checks supplier and SKU ownership before accepting edits or retries. [Tests and release limits](m11-replenishment-and-procurement-planning.md#verification-and-release-record)
