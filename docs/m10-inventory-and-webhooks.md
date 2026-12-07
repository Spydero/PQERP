# M10 · Restricted inventory visibility and webhook locking

**7 December 2026 · Closed after local verification and [owner acceptance](#owner-acceptance).** The original plan below was agreed on 6 December. The owner selected two fixes after testing merged revision `4d370bc`. See the [measurements and decisions](review/2026-12-06-decision-log.md#follow-up-verification--6-december-2026), [M9 acceptance](m9-review.md#owner-acceptance) and [M8 release conditions](m8-acceptance.md). Production remains on hold.

## Delivery structure

Use one isolated M10 worktree and two independently reviewable changes, each with its regression tests and workflow documentation. Start with inventory because it blocks ordinary work today. Follow with webhook contention before public deployment. Neither requires the other. No migration, new role, external service or feature flag is expected.

| Order | Deliverable | Completion evidence |
|---|---|---|
| 1 | Save baseline and plan | Reproductions, scope and protected decisions recorded |
| 2 | M10.1 inventory | Same stock for entitled users, correct actions, no catalogue privilege expansion |
| 3 | M10.2 webhook intake | Invalid deliveries bypass the locked row. Valid writes still serialise and honour current credentials |
| 4 | Acceptance | Record tested revisions, commands, outcomes, owner walkthrough and outstanding release checks below |

For each change first reproduce the failure in an automated test against the baseline. Run it again after the fix. Keep its code, tests and records together in a separate commit so either change can be reverted. Do not merge until both results and remaining limitations are recorded.

## M10.1 · Inventory for restricted staff

### Failure and decision

Northstar's Returns reviewer has inventory viewing and return rights without catalogue viewing. Both reviewer and Owner received the same stock through the scoped API when given SKU IDs. Main held nine blue mugs, five notebooks and zero large mugs. The reviewer saw “No inventory yet” and “Create SKU”. Catalogue listing and an attempted creation request were correctly denied with 403.

In `apps/web/src/app/page.tsx`, Workspace skips the catalogue request without `catalog.view`, substitutes an empty list and selects no SKU. In `views/inventory/Inventory.tsx`, the missing selection disables the stock query. An empty list triggers first-time setup. This makes permitted balances inaccessible through the normal selector. No missing stock or unauthorised write was demonstrated.

**Decision.** Inventory viewing includes the minimal identifiers needed to select stock, including zero-balance SKUs. Keep catalogue browsing and maintenance independently controlled. Showing stock must never change balances or staff grants.

### Implementation order

1. In the existing inventory router, controller and model add a read-only `GET /api/inventory/skus` using `scoped("view")`. Filter by the authenticated membership's organisation. Select only SKU ID, code, unit and product name, in code order. Match the existing web selector shape. Exclude catalogue metadata, costs and unrelated organisations. Reuse a projection only where the returned contract stays identical.
2. In Workspace separate catalogue data from inventory options. Reuse an already authorised catalogue result when available, otherwise fetch the inventory list for inventory viewers. Scope cache keys to organisation and endpoint. Keep the fallback local to inventory consumers. Inspect receipt, issue, transfer, report drill-down and back navigation for dependencies on the shared list. Never route inventory data into unrelated forms as a substitute for their permissions.
3. Resolve the selected ID against the current list. Preserve valid deep selections, warehouse and cutoff. When the prior selection becomes unavailable, clear stale detail before selecting an available SKU. Respect revocation, organisation changes and failures. An unavailable catalogue must not blank an independently authorised inventory screen.
4. Render loading, failed with retry, denied, successfully empty and populated states separately. Show zero as a valid balance. Offer SKU creation only with effective `catalog.catalog` authority. For an empty organisation give read-only staff a neutral message. Preserve the server as the authority for every request.
5. Check all actions newly exposed by a populated selector, including Receive, Issue and Transfer entry points on list and detail screens. Match draft, post and stock-control actions to their actual route grants and existing warehouse rules. Preserve preset permissions, return approval, count overrides and disposal restrictions. Hide or disable unavailable actions with a clear reason where useful.

### Acceptance tests

| Scenario | Required result |
|---|---|
| Same organisation, Owner and restricted reviewer | Same three fixture SKUs, balances, units and permitted movement history. Reviewer can open RB-208 and return to its stock view. Catalogue remains inaccessible. |
| Inventory viewer alone, catalogue viewer alone, neither, ordinary Operator and Owner | Test menu, direct API and writes separately. No unauthorised action succeeds. Keep authorised creation and ordinary posting usable. |
| Empty organisation, zero balance, slow response, failure and retry | Only a successful empty list shows an empty message. No false setup prompt or stale balance. |
| Change warehouse, cutoff, organisation or role during loading | No stale cross-organisation data. Invalid selections clear. Revoked requests are denied. |
| Delegated returns and stock controls | M9 authorisation and cancellation still work. No new posting, disposal or count authority. |

Use Playwright with separate sessions and delayed responses, plus scoped API checks for response fields and tenant isolation. Compare quantities and movement IDs before and after read-only checks. Use the fixture numbers only with the original unchanged data.

## M10.2 · Reject invalid webhook signatures before locking

### Failure and decision

In `apps/api/src/modules/commerce/routes.ts` the public hook starts a transaction and calls `connection()` from `intake.ts`. This helper takes a PostgreSQL row lock before signature verification. A bad delivery can wait behind a busy connection and occupy a transaction ahead of a valid delivery.

In a local six-connection pool, valid requests alone took 2–3 ms and valid requests alongside eight invalid ones took 5–10 ms. With a deliberate one-second lock, PostgreSQL showed the invalid request queued ahead of the valid one. Another connection responded in 5 ms. All 23 valid orders were accepted. No outage, authentication bypass or order loss was observed. The artificial lock explains most of the long wait.

**Decision.** Reject unauthenticated order deliveries before taking an exclusive lock. Keep serialisation for authenticated mutations. This reduces contention and does not eliminate database reads, network delays or all overload risks.

### Implementation order

1. Confine the change to public webhook admission. Keep the existing locking helper for workers, settings, recovery and final acceptance. Add a plain lookup selecting only connection identity, organisation, kind, enabled state, nonce and shop. Never fetch WooCommerce read credentials for admission. Preserve missing and paused connection behaviour.
2. Extract shared provider verification used by both stages. Preserve the raw body bytes, existing size and content limits, timing-safe signature comparison, header names, Shopify domain and installation binding, and current error responses. Do not log secrets, signatures or request bodies. Reject invalid requests without an interactive transaction, order, event or retry side effect.
3. Keep the narrowly recognised WooCommerce form ping as a read-only exception for enabled WooCommerce connections. It may acknowledge a handshake only. Reject other forms as before. Never allow an unsigned order or uninstall through this branch.
4. For signed deliveries, validate and normalise request-only data outside the critical section where safe. Avoid external calls there. Preserve provider topics, malformed payload handling and existing response precedence. Represent the validated action explicitly so a changed provider cannot reinterpret an earlier payload.
5. Start a short transaction only for authenticated work. Lock and reload the same connection using the existing helper. Require unchanged organisation, provider and shop binding, current enabled state and valid credentials. Recompute verification against current state, including rotated nonce or current Shopify installation and shop identity. Reject stale authority before any write. Use only the locked record for acceptance, cutover, audit attribution and uninstall. A concurrent settings change that commits first must win.
6. Keep receipt IDs, duplicate handling, conflicts, pause/resume, retries, worker scheduling and atomic writes intact. Moving network calls out of worker or recovery locks is separate work. Measure residual waits and record them independently.

### Acceptance tests

Use disposable PostgreSQL, a loopback API, synthetic signed fixtures and provider simulators. Extend the commerce integration harness. No live WooCommerce or Shopify installation is needed for local verification.

1. Hold connection A's row in a test transaction. While still holding it, require an invalid signature to complete with 401. Inspect PostgreSQL blockers if it waits. Assert zero intake writes. Use a bounded timeout and always release the fixture lock in cleanup.
2. Send a valid delivery to A and prove it waits for the lock before writing. A valid delivery to B must complete independently. Release A and verify one accepted receipt. Test concurrent repeats against the same source ID and compare resulting drafts and quantities.
3. Hold A, change pause or nonce inside the holding transaction, start a request signed against the previously committed state and observe it waiting. Commit the change. Require rejection with no write. Verify resume or a newly signed retry succeeds. Exercise removal and Shopify identity mismatch where supported.
4. Cover custom v1, WooCommerce native order creation and ping, Shopify order topics and uninstall. Include missing, altered and malformed signatures, changed raw bytes, invalid JSON, oversize bodies, wrong shop, unsupported forms, unknown connections and paused stores. Verify existing provider-specific response contracts and no unauthorised state changes.
5. Repeat the baseline workload with the same pool and payload sizes. Record statuses, wait relationships, latency range and stored counts. The pass criterion is completion of invalid requests while A remains locked, with correct authorised writes. Avoid machine-specific millisecond thresholds.

## Boundaries, rollback and records

No redesign of Members, change to independent approvals, widening of catalogue rights, commerce conflict clearing, automatic store updates or change to historical evidence. ADR-04 and the other deferred findings remain separate. Preserve M9 acceptance and all dated decisions.

If inventory leaks data or breaks legitimate access, revert its UI and endpoint together. If intake accepts stale credentials, loses orders or breaks replay, stop the affected rollout and revert the webhook change. Preserve queued receipts and reconcile source IDs using existing recovery procedures. Never delete audit rows or replay blindly.

At implementation update [database workflows](database-workflows.md), [permissions](permissions.md), [commerce intake](m7-commerce-order-intake.md), [webhook contract](m7-webhook-v1.md) where applicable, and [change notes](change-notes.md). Check the walkthrough and standards guide for affected content. At close refresh the README, roadmap and decision register.

## Acceptance record

**Local checks and owner acceptance passed on 7 December 2026.** Baseline investigation ran on macOS, Node 24, PostgreSQL 18 and Chromium against `4d370bc`. The following implementation results supersede the original plan.

Record each tested revision, environment, commands, before/after failures, final results, skipped cases and remaining release work. Run both TypeScript checks, affected inventory and role browser suites, commerce integration and retry tests. Verify the combined revision after both changes.

Owner walkthrough should be short. Compare one stocked SKU and one zero balance as Owner and reviewer, open the source receipt and confirm unavailable actions stay hidden. Review the automated webhook contention and rotation evidence. No need to recreate transactions or repeat unrelated Finance tests. Record owner acceptance separately from production approval.

### 7 December · Inventory implementation

The baseline browser check failed on the unauthorised Create SKU prompt. The fix uses the narrow stock endpoint consistently for stock screens, including users who also have catalogue rights. This keeps catalogue failures independent and avoids switching data sources when grants change. Inventory viewers use the same projection for report selectors. Other forms retain their catalogue source. No role definition or stock write changed.

Seventeen focused Playwright cases passed after correcting two test assumptions about the create response and selector label. They cover nine units, a zero balance, identical Owner and viewer stock evidence, empty and failed requests, retry, grant removal, tenant isolation and movement navigation after a delegated return.

### 7 December · Webhook implementation

Public delivery now reads only the connection ID, organisation, provider, shop, nonce and enabled flag before authenticating the raw bytes. Parsing happens before the write transaction. The enabled WooCommerce form handshake remains read-only. Signed writes lock and reload the scoped connection, verify the current signing material and check provider and installation identity again. Existing intake, conflict, recovery, worker and posting rules remain intact.

The nested Node test runner initially reported success without running the commerce fixtures. The harness now clears the inherited runner marker and checks the TAP output for both cases. With the corrected harness the old hook timed out waiting for a deliberately held lock. The new hook rejects altered or missing signatures and handles a valid ping while that lock is held.

The race tests observe a real PostgreSQL waiter before committing pause, provider change, key rotation or removal. Stale deliveries are rejected without an order. Concurrent valid repeats share one receipt. Native WooCommerce payloads and simulated Shopify delivery, recovery and uninstall passed.

### Combined evidence

Tested inventory commit `c7ef4f1` plus the webhook implementation in Git tree `cb480a94dbb625942ad5fa2922c0040878dbc6c6` before final documentation. Local macOS, Node 24, PostgreSQL 18, migrated isolated databases, Express, Next and Playwright Chromium with synthetic data.

| Check | Result |
|---|---|
| TypeScript API and web projects | Both passed with tsc -p against each project |
| Next production build | Passed with next build --webpack in a separate copy |
| playwright test | All 28 repository cases passed |
| node --import tsx --test --test-concurrency=1 tests/*.integration.ts | All 16 top-level cases passed, including the wrapper that ran both commerce fixtures |
| Separate Owner and reviewer browser sessions | Both showed 9 blue mugs, 0 large mugs and 5 notebooks. RB-208 opened the correct stock movements for both. |

Repeated the loopback timing check with six API pool slots. These samples show lock behaviour in this fixture only.

| Observation | Before | After |
|---|---:|---:|
| Ten valid deliveries sent individually | 2–3 ms | 2–5 ms |
| Valid delivery alongside eight invalid deliveries, ten rounds | 5–10 ms | 3–5 ms |
| Invalid delivery while A was held for about one second | 999 ms | 1 ms |
| Valid delivery waiting on A | 921 ms | 914 ms |
| Valid delivery on independent B | 5 ms | 4 ms |

PostgreSQL showed only the valid request waiting in the repeat. All 82 invalid requests returned 401 and all 23 valid requests returned 202, with 23 stored orders. Authentication still requires a database read. Pool saturation and long-running authorised work can still delay requests.

### Original owner walkthrough instructions

Compare Inventory under Owner and Returns reviewer. Select MUG-BLUE, MUG-BLUE-350 and NOTE-KRAFT. Confirm the same balances, including zero. The reviewer should have no Create SKU, Receive stock, Issue stock or Transfer stock action. Open Receipts → RB-208 → View stock movements and confirm the nine-unit balance. No posting or live store is needed. Review the lock evidence above and record acceptance or exceptions here.

No live provider, production load, Python suite or deployment verification was performed in this pass. Concurrent installation-secret replacement and every possible mid-request organisation switch were not individually simulated. No schema migration, statutory policy or valuation rule changed. The standards guide remains applicable. M8 release conditions remain open.

### Owner acceptance

**7 December 2026 · Passed and closed.** The project owner accepted both scoped fixes on local revision `0159261`, which includes inventory commit `c7ef4f1`. The closure commit changes documentation only. Earlier planning and pending entries describe the sequence leading to this decision.

**Manual inventory check.** The owner supplied a screenshot from Northstar Stationery under Returns reviewer. On the M10 instance at port 36010, the SKU selector showed MUG-BLUE at Main. The screen displayed 9 on hand, 0 reserved and 9 available. The movement history reconciled exactly.

| Visible source | Quantity |
|---|---:|
| Receipt RB-201 | +6 |
| Receipt RB-208 | +4 |
| Supplier return dispatched | −1 |
| Closing quantity | **9** |

The screenshot showed movement and stock control history. Create SKU, Receive stock, Issue stock and Transfer stock were absent. An earlier screenshot showed the old empty state. Separate sign-ins reproduced that state on M9 at port 35993 and confirmed the corrected display on M10. The final owner screenshot supersedes the earlier observation.

**Independent checks.** Separate browser sessions verified all three balances and navigation from RB-208 for both roles. Automated checks covered denied writes, tenant isolation, retry and revocation. The owner screenshot directly establishes the blue mug result only.

**Webhook acceptance.** The owner accepted the automated evidence above. Under the held lock the invalid delivery returned 401 in 1 ms, the valid one waited 914 ms, and all 23 expected intake records were present. Rotation, pause, removal, provider changes and concurrent repeats passed their local checks. No live merchant traffic was used.

**Final verification.** At closure the recorded results were checked against 28 passing Playwright cases and 16 passing top-level integration cases, including the two commerce fixtures within their wrapper. Both TypeScript checks and the production web build passed during implementation. Git confirmed the application and tests match the tested tree. The suites were not rerun for this documentation-only closure.

No M10 acceptance items remain. The limitations above and [M8 production release conditions](m8-acceptance.md) remain in effect. The separate Members navigation observation and 16 undecided original findings remain outside M10.

## Pytest follow-up · 7 December 2026

The original acceptance run used browser and TypeScript integration checks. Existing commerce pytest cases exercised signatures and delivery, but did not hold the connection row. The original acceptance record above describes that earlier run.

Added [two HTTP regressions](../tests/test_m10.py) against application revision `82d44ea`. No application behaviour changed.

- A restricted reader sees only the organisation's minimal SKU fields and the same nine-unit stock as the owner. Catalogue reads, creation and cross-organisation access return 403. Switching to catalogue-only access removes inventory lookup in the same session.
- A real PostgreSQL transaction holds the new test connection row. An invalid signature returns 401 with no order recorded. PostgreSQL identifies the test transaction as a blocker while the valid delivery is pending. Releasing the row allows 202 and one recorded order. This checks ordering independently of machine speed.

Use an isolated migrated database and running API. Configure psql through PGHOST, PGPORT, PGDATABASE and PGUSER (or a service) for that same database, with permission to lock the test row. Supply authentication through normal local PostgreSQL configuration. Set PQERP_TEST_URL to the test server origin. From the repository root run the following in the pytest environment.

```sh
PQERP_TEST_LOCKS=1 python -m pytest -q tests/test_m10.py tests/test_commerce.py
```

All four passed locally with Node 24.22.2, PostgreSQL 18.6, pytest 9.2.0 and synthetic records. Both M10 cases passed again separately. Without the opt-in, the reader case passed and the database lock case explicitly skipped. HTTP-only runners need no database credentials. Keep the browser and integration coverage for visible controls and provider races. No full suite, live store or production run was performed for this supplement.

**Merge verification · 7 December 2026.** After integrating M11 main `0f788c1`, all 13 cases across test_m10.py, test_commerce.py and test_replenishment.py passed on the migrated isolated database with the lock probe enabled. Both milestones retain their documentation. This targeted run leaves the existing M11 release conditions unchanged.
