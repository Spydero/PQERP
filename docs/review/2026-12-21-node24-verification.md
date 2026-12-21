# PQERP backend and browser verification · 21 December 2026

**Follow-up · 21 December 2026.** All three findings were later fixed and [verified locally](findings/2026-12-21-frontend-issues.md#resolution-history). The investigation below records the original behaviour.

**Result.** No Node-specific regression was observed. One reproducible stale report needs a product fix. Two further issues concern browser validation and handling unexpected response shapes. The proposed changes were exercised only in a disposable copy.

[Frontend issue log](findings/2026-12-21-frontend-issues.md) · Track priorities, closure checks and resolution history separately.

## Reproducible findings

1. **High priority · The low-stock table can miss a real shortage.** In the Reports fixture, save a minimum of 3 for CUP at Main, immediately switch to Below minimum, select Main and search for CUP. Delay the write by 350 ms and hold the actual report responses for 900 ms after fetching them. After 2.4 seconds the summary and a fresh filtered API request both showed one match while the displayed table showed zero. Failed 2/2 on each runtime. The delayed browser test used real response bodies. The test in the local upgrade checkout waits for the edit to finish, so it does not cover this ordering.

   An initial read can still be running when the write invalidates queries. TanStack Query can reuse that pending result. Cancelling the affected organisation's in-flight position and below-minimum reads before invalidation triggered a fresh request and passed 2/2. Keep the normal save test and add independent coverage that controls response ordering. Until fixed, wait for the editor to close before switching reports and refresh if counts disagree.
2. **Invoice series · Browser validation is disabled.** In Billing → Invoicing setup, Chromium logged an invalid pattern for the unescaped hyphen. The field accepted `lower`, `12!` and `ABCDEFGHIJK` as valid. The API returned 422 for each and preserved the previously accepted `A-12`. Escaping the hyphen restored browser validation for all four examples. No invalid data was saved.
3. **Resilience · Unexpected HTTP 200 bodies can break a page.** Simulating `{}` instead of the expected payload caused an uncaught rendering error in all five views below. Normal server responses did not exhibit this defect. Explicit 503 responses displayed an error in each view. The prototype checked these top-level shapes at the query boundary and displayed a local error for each incomplete response. It does not validate every nested field. Purchasing still lacks a dedicated retry control for this list.

| Screen | Read endpoint | Minimum check in prototype |
|---|---|---|
| Inventory | `/api/inventory/stock` | Finite on-hand quantity and movement array |
| Reports | `/api/inventory/reports/position` | Rows array and totals present |
| Billing | `/api/finance/documents` | Array |
| Sales | `/api/sales/orders` | Array |
| Purchasing | `/api/purchasing/orders` | Array |

## Scope and evidence

Tested the uncommitted Node upgrade on `490eb26` following the [upgrade plan](../node24-upgrade-log.md), macOS arm64, Node 24.24.0, npm 11.21.3, PostgreSQL 18, Python 3.13 and Chromium. Used a fresh locked install and isolated test database, applied the existing migrations and grants and started the production web build with the API using the restricted runtime role. No production database or live stores were used.

- Passed generation, production build, type checks, 36 Node tests, 84 pytest tests and 30 Playwright tests. A temporary observer recorded browser errors, failed requests, HTTP statuses and JSON parsing without changing application responses.
- The 30 browser tests produced 992 observed API responses. All six 5xx responses were deliberate simulated failures. The two failed requests exercised a dropped reply and a stalled session. No unexpected page exceptions or invalid JSON were observed during the standard suite. One successful sign-out body became unreadable on reload. A separate direct request confirmed the success response.
- Independently opened 16 owner views with seeded stock. Verified 11 list endpoints returned arrays. Compared report, summary and export rows across 14 report types, including empty results. Six concurrent submissions for one receipt all returned 200. Stock increased by exactly 17 units with one movement.
- Repeated the independent probes with Node 24.22.2 serving the same build. The results matched, including all three findings. This comparison isolates runtime behaviour. It does not compare different builds or re-run the full standard suite on the old runtime.
- Prototype verification on 24.24.0 covered a fresh production build, type checks, the delayed report, browser validity, fault injection and the browser suite. It did not change the API or run against hosted CI. Review and permanent regression tests remain before adoption.

## Limits

The tests cover the repository suites and the stated scenarios. They do not establish complete endpoint or role coverage, real merchant connectivity, live tax registration, proxy behaviour, sustained load, or other browser engines. The [M8 release hold](../m8-acceptance.md) remains in place.
