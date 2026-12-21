# Node.js 24 upgrade plan and change log

**20 December 2026 · Open · Planning only**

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
