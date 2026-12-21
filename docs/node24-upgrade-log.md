# Node.js 24 upgrade plan and change log

**21 December 2026 · Project runtime verified locally and in GitHub Actions**

[Local results and outstanding release checks](#verification-results)

### 20 December 2026 · Original plan

**Decision** Keep PQERP on Node 24 LTS. Test 24.24.0 first in isolation. Change the default runtime only after the checks below pass. The [original finding](https://github.com/Spydero/PQERP/blob/ad187ff0b5a94346f1c238f941afb2a1d44ca4f7/docs/review/findings/node24-security.md) stays open. The [M8 production hold](m8-acceptance.md) remains in force.

## What we know

| Evidence | Result | What remains |
|---|---|---|
| Local Mac, Apple Silicon, Homebrew `node@24` | Node 24.22.2, npm 11.19.1, OpenSSL 4.1.0, module ABI 137. Local HEAD `086e921` has unrelated edits and trails remote main by 35 commits. | Preserve that checkout. Use a clean copy of the latest main for verification. |
| [Main CI run on ad187ff](https://github.com/Spydero/PQERP/actions/runs/50351049282) and [PR 13](https://github.com/Spydero/PQERP/actions/runs/50350237954), 18 December | Both selected Node 24.22.3 and npm 11.19.1 despite the floating `24` setting. Main passed on Ubuntu 24.04 with PostgreSQL 18. The Node runner reported 36 passes, pytest 84 and Playwright 30. | Compare test names and counts against a fresh baseline on the same commit. A green run on a floating major cannot confirm the candidate. |
| Temporary official macOS arm64 binary, 18 December, `086e921` | 24.24.0 passed type checks and Next.js build with existing dependencies. Express and Better Auth loaded. Prisma Client initialised without a database connection. | Repeat from a clean install on current code. No full candidate run or Homebrew candidate verification yet. |
| Lockfile on both revisions | SHA-256 `d3ff67b833d5ac8901f4b05ba7a9b7e0f7fdd520f68507dee1da55484d06cb1c` | Recalculate for the chosen commit and compare before and after each run. |

The [Node release index](https://nodejs.org/dist/index.json) and [Homebrew formula](https://formulae.brew.sh/formula/node@24) both list 24.24.0. Recheck on execution day. If a newer security release appears, review the intervening changes, enter a new target here and repeat the comparison before switching. Record the actual version of each running process, including any separately managed deployment. Deployment versions and proxy settings remain unknown.

## Vulnerabilities and expected behaviour

These are upstream fixes. Exposure depends on which endpoints, TLS settings and runtime features PQERP actually uses. The API binds to loopback in `apps/api/src/server.ts`. Confirm where public TLS and HTTP/2 terminate. A reverse proxy can have its own independent patch requirements.

| Release and risk | Change in Node | PQERP impact and verification |
|---|---|---|
| [24.22.3, 11 November](https://nodejs.org/en/blog/release/v24.22.3) · seven distinct high severity CVEs | CVE-2026-123863, 123865, 123866 and 123874 address HTTP/2 stream memory and lifetimes. CVE-2026-123864 guards HTTP parser re-entry. CVE-2026-126051 fixes a remote TLS server crash. CVE-2026-123872 restricts server identity changes and mutual TLS session reuse. | Local 24.22.2 lacks these fixes. No direct HTTP/2 server found in API source. Verify the actual ingress, aborted requests, reconnects and API availability after cancellation. |
| [24.23.0, 30 November](https://nodejs.org/en/blog/release/v24.23.0) · compatibility | Adds Buffer and HTTP header helpers and changes test runner async context tracking. Official npm moves to 11.21.3. | No adoption of new APIs planned. Compare clean installs, test discovery, timeouts, concurrency and open handles. |
| [24.24.0, 9 December](https://nodejs.org/en/blog/release/v24.24.0) · high · CVE-2026-143941 | Keeps file handles alive during HTTP/2 reads when a stream resets, preventing a remote crash. | Check the web server and deployed ingress for HTTP/2 file serving. Interrupt an ordinary static download in staging and verify subsequent requests succeed. |
| High · CVE-2026-143942 and CVE-2026-143943 | Rechecks client authorisation after TLS renegotiation and verifies bracketed IPv6 addresses against certificate IP identities. | Check any client certificate gateway. Test valid hosts and mismatched certificates. An invalid identity must fail even if an older runtime accepted it. |
| High · CVE-2026-143948 | Prevents public PEM parsing from prompting for input and stalling the event loop. | No direct public PEM import found in API source. Check authentication, webhook signatures and credential decryption. HMAC and hashing use different code paths. |
| [December advisory](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) · additional fixes | HTTP/2 memory limits and shutdown, TLS trust and session reuse, proxy credential redaction, destroyed sockets, worker block lists and filesystem permissions. | Check HTTPS failures, redacted errors and request cancellations. Inventory runtime flags and any worker or proxy configuration before assigning exposure. |

**Known compatibility concern.** [Node issue 68144](https://github.com/nodejs/node/issues/68144) was open on 20 December. It reports intermittent socket hang-ups during TLS over CONNECT tunnels on 24.24.0. WooCommerce uses direct `https.get` with `agent: false`, pinned DNS and certificate checks. Shopify and Clear use `fetch`. Check proxy use in each environment, including package installation. If a tunnel is required, repeat requests through that exact route and compare with a permitted direct fixture. Block rollout on unexplained failures. Keep certificate verification enabled.

**Binary differences.** The official builds retain V8 13.6.233.17 and module ABI 137. Official OpenSSL moves from 3.5.9 to 3.5.10. Homebrew links against OpenSSL 4. Verify actual linked versions on each host. A successful official binary test alone cannot establish Homebrew compatibility. Rebuild generated clients and test native libraries per OS and architecture.

**Separate dependency risk.** The 20 December npm audit reported four high entries and zero critical. Prisma 6.19.3 and its config package inherit two advisories involving [deepmerge-ts recursion](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) and [Effect regular expressions](https://github.com/advisories/GHSA-7589-6fvf-x4pw). Runtime reachability is unconfirmed. A Node update leaves these dependencies unchanged. Track remediation separately. Avoid forced audit fixes or a Prisma major upgrade during this comparison.

## Change register

Update this table **before** making each change. Record the actual result in the dated log below. Add a row for any newly discovered file or system change before proceeding.

| Item | Before → proposed | State and reversal |
|---|---|---|
| This file | New plan and dated evidence | Created locally 20 December. Only change in this phase. |
| Verification workspace | Clean main at recorded SHA → separate copies per runtime with disposable databases, generated Prisma clients, build output, Chromium and test reports | Pending. Remove only temporary resources after retaining sanitised evidence. |
| `.github/workflows/ci.yml` | Floating `24` → exact tested version for verification and release, with runtime versions logged | Proposed. Compare against existing baseline separately. Review patch availability on each security advisory. Revert the isolated CI commit if needed. |
| Local development | Keep Homebrew 24.22.2 available while testing a side-by-side 24.24.0 runtime using a session-local PATH | Pending. Restore the old PATH and restart both processes to reverse. No global shell edits. |
| Homebrew and dependent tools | Preview `brew upgrade --dry-run node@24`, record dependent formula changes, npm version and other consumers. Switch only after testing the actual bottle in an isolated Mac environment and confirming a working fallback. | Pending. If the preview adds unrelated upgrades or changes the target, stop and reassess. Preserve a verified previous runtime independently of Homebrew cleanup. |
| README and original finding | Document the validated version, checks, exceptions and link this record when evidence is complete | Pending. Keep the issue open while gaps remain. Review release guides if setup or shipped behaviour changes. |
| Any deployed API, web process or background jobs | Inventory first. Record current image or binary, startup command and rollback artifact. | Deferred under M8. No deployment authorised by this plan. |

**Expected unchanged** — all package manifests, lockfile, Node types, application source, Prisma schema and migrations, grants, business data, secrets, certificates and connector settings. No rewrite of posted evidence. Any required code fix gets its own diff, regression test and log entry. Apply project documentation rules if behaviour changes.

## Execution and acceptance

1. **Freeze the comparison.** Fetch main, record its SHA and lockfile hash, and keep the dirty checkout separate. Capture `command -v node`, `node -p 'process.execPath'`, `node -p 'process.versions'`, `npm -v`, OS, architecture, database version and runtime flags without secrets. Verify fallback startup before changing defaults. Use only temporary credentials, synthetic records and mock services. Isolate scanners from real stores.
2. **Build a baseline.** Use the same application SHA, fixture seed and test commands on macOS 24.22.2 and Linux 24.22.3, then repeat on 24.24.0 on both platforms. Use independent directories, ports and fresh PostgreSQL 18 databases. Record package manager differences. If installation diverges, repeat with the same npm version to isolate the cause.
3. **Follow the [workflow at ad187ff](https://github.com/Spydero/PQERP/blob/ad187ff0b5a94346f1c238f941afb2a1d44ca4f7/.github/workflows/ci.yml).** Install with `npm ci`, run `npm run generate`, install Python 3.13 test requirements and Playwright Chromium, then run `npm run build` and `npm run check`. Verify a clean tracked diff. Run full and production-only npm audits and compare advisory IDs separately from functional results.
4. **Verify database isolation before migration.** Confirm the disposable database name, host and role. Apply existing migrations there using the test owner and apply `ops/runtime-grants.sql` for the restricted test role. Run `node --import tsx --test --test-concurrency=1 tests/*.test.ts tests/*.integration.ts`. Confirm transaction rollback, readiness, grants, competing postings and duplicate retries. Never use a live database for this suite.
5. **Run the production build locally.** Start the API with the restricted database login and no owner credentials. Start Next.js on loopback using the matching API port. Poll `/api/auth/get-session`, then run `python -m pytest -q tests` and `npx playwright test '\.spec\.ts$'`. Stop both after every run. Compare failures, skips, test names and duration by suite.
6. **Exercise the targeted cases below.** Record which are automated, manual, simulated or unavailable. Repeat after a cold restart and a second clean start. Confirm only one worker and scanner set runs per intended API instance.
7. **Decide.** Require the exact selected runtime in logs, all applicable tests passing, no lost coverage, unchanged lockfile and persisted business results, successful recovery rehearsal and no unexplained TLS, latency, memory or process errors. Any untested required path remains open. Once local and CI checks pass, switch development defaults, restart, recheck versions and repeat smoke tests. Record a separate decision for any future deployment.

| Targeted check | Required observation |
|---|---|
| Better Auth, staff and permissions | Login, existing session across restart with the same test secret, expiry, logout and tenant isolation behave as before. |
| WooCommerce, Shopify and webhook intake | Read a synthetic credential sealed on the baseline. Test valid and invalid certificates, timeout, retry, valid and invalid signatures, repeated delivery and restart mid-scan. No credential leakage, duplicate order or double reservation. Use a real local TLS fixture because mocked transports can skip the handshake. |
| Finance and Clear registration | Simulate timeout after provider acceptance, reconcile by lookup and verify a single registration. Preserve the reconciliation state across restart. No live submissions. |
| Stock, sales, procurement, returns and valuation | Compare quantities, reservations, shortages, receipts, reversals, costs, totals, close signatures and audit entries on identical fixtures. Check business-date boundaries and rounding. |
| Reports, PDFs and web routing | Compare source drill-downs, filters, CSV values, PDF text and totals, Unicode and time zones. Verify API rewrites, static assets and a cancelled download. Ignore only documented variable IDs or timestamps. |

## Rollback and final debugging

**Stop immediately** on data differences, extra postings, weaker permissions, failed certificate checks, repeated socket failures, crashes or missing tests. Pause test workers and outbound jobs. Preserve sanitised logs and test evidence. Restore the previous verified runtime, matching dependency directory and build, restart with the original configuration and confirm versions, readiness, login and read-only totals. Reconcile uncertain provider calls before retrying. Do not reverse migrations or restore business data for a runtime-only change. Treat a return to an older vulnerable runtime as temporary and restrict exposure.

| Symptom | Debugging sequence |
|---|---|
| Build, Prisma or native module error | Compare executable path, architecture, npm, ABI and linked OpenSSL. Repeat clean install and generation in a fresh copy. Compare official and Homebrew binaries. |
| Socket hang-up or certificate failure | Record sanitised error code, hostname class, direct or proxy route, CA source, IP family and timeout. Compare baseline and candidate with identical fixtures. Check issue 68144. |
| API unavailable or tests hang | Check port collisions, database readiness, grants, fixture URLs, stale processes and worker shutdown. Reproduce the failing file alone, then with the full serial suite. |
| Duplicate or missing business effect | Stop retries. Compare fixture IDs, audit events, queue state and transaction boundaries. Reconcile externally accepted work before resuming. |

For each failure record the first failing step, expected and observed result, baseline comparison, root cause, fix commit and retest. After any fix rerun the failing case, the entire suite and rollback rehearsal. Retain redacted logs only. Finish with an explicit go or hold decision.

## Dated execution log

| Date | Revision and environment | Action and evidence | Decision and outstanding work |
|---|---|---|---|
| 2026-12-20 | Local `086e921`, remote `ad187ff` | Reviewed releases, Homebrew metadata, CI logs, source paths and workflow. Compared lockfile hashes and ran npm audit. Created this plan. | **Hold switch.** No runtime, dependency, CI, database or deployment changes. Candidate regression, Homebrew comparison, debugging and rollback rehearsal remain pending. |

Append one row per change or test run. Include exact Node, npm and OpenSSL versions, OS, SHA, affected files or processes, before and after values, command, results and skips, evidence link, rollback outcome, unresolved defects and decision.

### 21 December 2026 · Implementation register

Base `490eb26` in a separate checkout. Before switching, test the existing runtime and the 24.24.0 official distribution with isolated dependencies and disposable databases. Add `.nvmrc` as the shared project and CI selector, change `.github/workflows/ci.yml` to consume it and verify the running version, and document activation, evidence and limitations in README, this log, change notes and the original finding. Install the official distribution under ignored `.local/` for development. Undo by restoring the previous PATH and reverting the selector and workflow together. No dependency or schema edits planned.

The refreshed Homebrew preview includes libnghttp2 1.71.0, ca-certificates 2026-12-03, OpenSSL 4.1.1, simdjson 5.4.1, SQLite 3.55.0 and xz 5.8.5. Keep these shared libraries unchanged during comparison. Check the bottle in isolation. Use temporary test scripts, private PostgreSQL clusters and disposable Linux containers only for verification.

**Test edit registered before rerun.** The first official Mac candidate passed 36 Node and 84 HTTP tests but the browser suite passed 29/30. The low-stock summary showed one pair while the table was empty. The baseline passed 30/30. Both passed the unchanged report test 10/10 in isolation. The test can navigate while the minimum write and query refresh are still pending. In `tests/reports.spec.ts`, wait for the editor to close on success before selecting the report. Preserve all result assertions. A runtime-specific cause is unproven. Revert this single wait independently if necessary.

**Local activation.** Create an ignored `.local/activate-node` in the isolated checkout to select the verified Mac binary in the current shell. Keep sanitised test totals under `.local/`. Neither local helper nor machine-specific evidence is distributed. Restore the generated `apps/web/next-env.d.ts` to its original tracked contents after the build, which changed only the Next.js output paths.

### Verification results

**21 December 2026 · Use Node 24.24.0 for development.** Tested the application at `490eb2677caa5192b1b03a6cc3347d5e3d7f5fa9` plus the report test wait (Git blob `666943c`), `.nvmrc` (`2d13ceb`) and workflow (`fa90b6f`). All five clean installations used the lockfile hash above, Python 3.13, Chromium and PostgreSQL 18 with separate test databases. Mac ran 26.5.2 on arm64. Linux ran Debian Bookworm arm64 in Docker. Counts below are passed tests. No skips were reported.

| Environment | Node / npm / OpenSSL | Node tests | HTTP | Browser |
|---|---|---:|---:|---:|
| Mac installed baseline | 24.22.2 / 11.19.1 / 4.1.0 | 36 | 84 | 30 |
| Mac official distribution | 24.24.0 / 11.21.3 / 3.5.10 | 36 | 84 | 30 |
| Mac isolated Homebrew bottle | 24.24.0 / 11.21.3 / 4.1.1 | 36 | 84 | 30 |
| Linux baseline | 24.22.3 / 11.19.1 / 3.5.9 | 36 | 84 | 30 |
| Linux candidate | 24.24.0 / 11.21.3 / 3.5.10 | 36 | 84 | 30 |

- Ran the install, generation, build, type checks, migration, grants and suite commands in steps 3–5. Linux used a local equivalent of the CI services. The workflow runtime check accepted 24.24.0 and rejected 24.22.2 locally. The pinned [CI workflow](../.github/workflows/ci.yml) still needs a hosted run.
- The Mac bottle initially failed to load libraries outside Homebrew. Relocating its temporary library references resolved the ICU and OpenSSL loader errors. No system libraries were replaced. The official candidate is installed under the prepared checkout's ignored `.local/` directory. Run `source .local/activate-node` from that checkout root in each development shell. The Mac default remains 24.22.2.
- The corrected report test passed five more runs with a simulated 500 ms save delay. The original intermittent failure was never reproduced in isolation. The wait covers normal save completion. Rapid navigation during a pending write remains a separate, unverified case.
- All three Mac binaries read a synthetic WooCommerce credential sealed on 24.22.2. Each accepted ten trusted HTTPS requests and rejected a mismatched certificate on loopback. No live stores or finance providers were contacted.
- Restarted both services against the same disposable data on 24.22.2 → 24.24.0 → 24.22.2 → 24.24.0. The same session and organisation remained accessible. Ordered row checksums matched for 282 movements, 83 finance documents and 76 sales orders. An interrupted static asset request followed by ten session requests passed on each start. Readiness polling recovered from startup connection refusals and one transient 500 before the first baseline session check.
- Both npm audit modes still report four high entries in the Prisma chain and no critical entries. No package versions changed. Retain the [M8 hold](m8-acceptance.md). Hosted CI, actual deployment and proxy topology, HTTP/2 ingress, live-provider behaviour and sustained load remain unverified. No production changes.

### 21 December 2026 · Independent backend and browser review

The [verification report](review/2026-12-21-node24-verification.md) supersedes the earlier uncertainty about rapid navigation. All 150 standard tests passed. A controlled delay reproduced a stale low-stock table twice on each runtime. The server returned the correct row on a fresh read. The review also identified an invalid invoice-series pattern and five missing-response handling gaps under simulated HTTP 200 responses. These findings also occurred on 24.22.2. A temporary frontend prototype passed the build, type checks, 30 browser tests and targeted checks. The prototype remains separate from the upgrade. No backend, database or deployment changes were made to address these findings.

### 21 December 2026 · Frontend fixes verified locally

The three [independent review findings](review/findings/2026-12-21-frontend-issues.md#resolution-history) now have application fixes and permanent regression tests. The complete local suite passed on Node 24.24.0. See the hosted result below.

### 21 December 2026 · Repeat debugging

The original 157 tests passed. Additional checks found stale empty messages after a failed refresh in Sales, Billing and Cash & Bank. The revised frontend passed 164 tests locally, plus narrow viewport and populated order checks. See the [UI-02 follow-up](review/findings/2026-12-21-frontend-issues.md#resolution-history). See the hosted result below.


### Hosted verification

On 21 December 2026, [GitHub Actions](https://github.com/Spydero/PQERP/actions/runs/50788444930) verified commit `d580fc7` in PR #16 on Ubuntu 24.04 with PostgreSQL 18. The runtime check confirmed Node 24.24.0, npm 11.21.3 and OpenSSL 3.5.10. The build, type checks, 36 Node tests, 84 HTTP tests and 44 Chromium tests passed. Deployment inventory, proxy behaviour and the M8 production decision remain open.
