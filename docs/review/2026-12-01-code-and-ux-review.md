# Code and UX review — decision records

| | |
|---|---|
| **Date** | 2026-12-01 |
| **Revision reviewed** | `086e921` (main) |
| **Scope** | `apps/api` (Express, Prisma, better-auth), `apps/web` (Next.js), README, screenshots |
| **Method** | Static read of the source. Every finding was traced to the cited lines. Nothing was run. |
| **Status of all records** | Proposed |

## Summary

PQERP is unusually disciplined for a project of this age. Money uses `Decimal`, every API call goes through an org-scoped transaction (`scoped()` in `apps/api/src/http.ts`), webhook HMACs use a constant-time compare, and the WooCommerce fetcher has thorough SSRF protection. The review found no critical vulnerabilities and no cross-tenant data access.

The main risks are in four areas:

- **Control gaps:** an Admin can get around the two-person approval, and custom roles can't use some of the approval rights they are given.
- **Commerce intake robustness:** the API takes a row lock before checking the webhook signature, and an import conflict can never be cleared.
- **Irreversible actions without confirmation** in the UI.
- **No URL routing:** you can't link to, refresh or go back to a screen.

Each record below follows the same format: **Context** (what is wrong and where), **Impact** (a concrete failure), **Decision** (the proposed fix), and **Consequences**.

| # | Title | Area | Severity |
|---|---|---|---|
| [ADR-01](#adr-01) | Admin can bypass two-person approval via staff logins | API / controls | Medium |
| [ADR-02](#adr-02) | Webhook row lock is taken before signature check | API / availability | Medium |
| [ADR-03](#adr-03) | Commerce conflicts can never be cleared | API / commerce | Medium |
| [ADR-04](#adr-04) | Replayed webhook resets imported order to Pending | API / commerce | Low |
| [ADR-05](#adr-05) | Custom roles can't use granted approval rights | API / RBAC | Low–Medium |
| [ADR-06](#adr-06) | Operators can submit unsigned orders attributed to an Admin | API / audit | Low |
| [ADR-07](#adr-07) | Malformed or oversized JSON returns 500 | API | Low |
| [ADR-08](#adr-08) | No rate limiting on sign-in or staff activation | API / security | Low |
| [ADR-09](#adr-09) | Staff access history omits custom-role assignments | API / audit | Low |
| [ADR-10](#adr-10) | Single-page app with no URLs | Web / UX | High |
| [ADR-11](#adr-11) | Irreversible postings have no confirmation | Web / UX | High |
| [ADR-12](#adr-12) | Some Finance buttons can be double-submitted | Web | Medium |
| [ADR-13](#adr-13) | Finance shows false empty states while loading | Web / UX | Medium |
| [ADR-14](#adr-14) | Timestamps mix org timezone and browser timezone | Web / UX | Medium |
| [ADR-15](#adr-15) | Valuation table is unreadable on narrow screens | Web / UX | Medium |
| [ADR-16](#adr-16) | Internal IDs shown instead of names or references | Web / UX | Medium |
| [ADR-17](#adr-17) | Navigating away silently discards form input | Web / UX | Medium |
| [ADR-18](#adr-18) | Remount keys reset view state | Web | Medium |
| [ADR-19](#adr-19) | Monolithic Finance component with a shared mutation | Web / maintainability | Medium |
| [ADR-20](#adr-20) | Jargon-heavy labels on high-stakes actions | Web / UX | Low |
| [ADR-21](#adr-21) | README setup and tests are tied to one machine; no CI | Onboarding | Low |

---

## API

<a id="adr-01"></a>
### ADR-01 — Admin can bypass two-person approval via staff logins

**Severity:** Medium · **Files:** `apps/api/src/modules/organization/models/staff.ts:19-56`, `apps/api/src/modules/finance/controls.ts:39-44`

**Context.** Refunds, supplier payments and transfers above the review threshold need approval from someone other than the draft's author. An Admin can create an Operator staff login, or reset an existing one, and the API returns the one-time setup code to that Admin.

**Impact.**
1. Admin A creates staff login `x` and activates it through `/api/staff/activate`.
2. A signs in as `x` and drafts a supplier payment.
3. A signs back in as themselves, approves the draft (A is not its author, so `canReview` passes) and posts it.

One person has moved cash under a control that is meant to need two.

**Decision.** Treat whoever created or last reset an author's credentials as a co-author when checking approval (`approvalState`). Or deliver setup codes out of band rather than in the API response.

**Consequences.** The segregation-of-duties control holds as documented. Small teams where one Admin onboards everyone may need an Owner for these approvals.

<a id="adr-02"></a>
### ADR-02 — Webhook row lock is taken before signature check

**Severity:** Medium · **Files:** `apps/api/src/modules/commerce/routes.ts:39-54`, `apps/api/src/modules/commerce/intake.ts:15-18`

**Context.** `POST /api/webhooks/v1/orders/:id` opens a transaction and runs `connection()`, which does `SELECT … FOR UPDATE` on the connection row. Only after that does it check the HMAC. The connection id is part of the public webhook URL. The same lock is also held during network calls: the Shopify order fetch (`intake.ts:203`), the Shopify recovery fetch (`routes.ts:336`), and up to two 12-second WooCommerce reads (`woo-installation.ts:84`).

**Impact.** A flood of unsigned 2 MB POSTs queues on the row lock. Each waiting request holds a pooled database connection for up to the transaction timeout. The pool runs out, the whole API stops responding, and the commerce worker stalls on the same lock.

**Decision.** Read the connection without a lock, verify the signature (and the Shopify shop domain), and only then open the locking transaction. Move outbound HTTP calls outside database transactions.

**Consequences.** Unauthenticated traffic costs one indexed read. The intake path has to tolerate the connection changing between the verify step and the lock step, for example by re-checking `enabled` inside the transaction.

<a id="adr-03"></a>
### ADR-03 — Commerce conflicts can never be cleared

**Severity:** Medium · **Files:** `apps/api/src/modules/commerce/intake.ts:60-65`, `apps/api/src/modules/commerce/routes.ts:369`, `apps/api/src/modules/sales/models/orders.ts:148-151`, `apps/api/src/modules/finance/invoices.ts:10`

**Context.** `conflict = !!old?.conflict || …`, so once the flag is set it stays set. Replay is refused while it is set, and no route resets it. `checkIntake` returns 409 for allocate, ship and invoice unless the intake row is `Imported`.

**Impact.** A Shopify order is imported, then edited or fulfilled in Shopify. `orders/updated` moves the row to `Review` for good. The ERP sales order can only be cancelled. It can never be shipped or invoiced.

**Decision.** Add a permissioned "Accept current source" action that stores the new snapshot, clears `conflict`, returns the row to `Pending` or `Imported`, and writes an audit event.

**Consequences.** Reviewers get a way to resolve conflicts. The accept action needs its own audit trail and its own acceptance tests.

<a id="adr-04"></a>
### ADR-04 — Replayed webhook resets imported order to Pending

**Severity:** Low · **File:** `apps/api/src/modules/commerce/intake.ts:77-89`

**Context.** When there is no conflict, `accept()` always writes `status: "Pending"`, even if the row is already `Imported` with a sales draft. Deliveries are not deduplicated by event or delivery id.

**Impact.** A WooCommerce retry, or a replayed signed body, makes sales actions return 409 until the worker runs again. If the connection is paused, the order stays stuck, because the worker skips paused connections.

**Decision.** If the row has a `draftId` and the payload is unchanged, keep `Imported` and only log the event. Deduplicate on `X-Shopify-Event-Id` and `X-WC-Webhook-Delivery-ID`.

**Consequences.** Webhook handling becomes idempotent. Storing the delivery id needs a small schema addition.

<a id="adr-05"></a>
### ADR-05 — Custom roles can't use granted approval rights

**Severity:** Low–Medium · **Files:** `apps/api/src/modules/inventory/models/receipts.ts:143`, `apps/api/src/modules/returns/models/returns.ts:180`, `apps/api/src/modules/organization/routes/access.ts:115`

**Context.** Custom-role members are stored with `role: "Operator"`. Some model functions reject `ctx.role === "Operator"` directly instead of checking the right that was granted.

**Impact.** A custom role with `purchasing.purchaseApproval` passes `scoped()`, but approving an arrival that affects a stock count always returns 403 "Owner or Admin approval required". Return disposal is always refused, even with `returns.returnApproval`.

**Decision.** Replace these role checks with a helper such as `can(ctx, "purchasing.purchaseApproval")` that checks `customRights` for custom roles and `grants` for built-in roles.

**Consequences.** The role editor's promises match what the API enforces. Every other remaining `ctx.role ===` check should be audited the same way.

<a id="adr-06"></a>
### ADR-06 — Operators can submit unsigned orders attributed to an Admin

**Severity:** Low · **Files:** `apps/api/src/modules/commerce/routes.ts:319-334`, `apps/api/src/modules/commerce/intake.ts:220`

**Context.** The recovery route needs only the `draft` permission and accepts a raw, unsigned Custom or WooCommerce order body. The worker then creates the sales order as `c.actorId`, the user who created the connection.

**Impact.** An Operator can post a made-up order. It becomes a sales draft with an automatically created customer, and the `sales.imported` and `customer.created` audit entries name the Admin.

**Decision.** Require a stronger permission (e.g. `salesApproval`) for recovery, and record the requesting user as the actor.

**Consequences.** The audit trail reflects who actually acted. Operators lose a recovery path they probably shouldn't have.

<a id="adr-07"></a>
### ADR-07 — Malformed or oversized JSON returns 500

**Severity:** Low · **File:** `apps/api/src/server.ts:72-103`

**Context.** The error handler doesn't recognise body-parser errors (`entity.parse.failed`, `entity.too.large`). They are logged as unexpected errors and returned as 500 "Request failed."

**Decision.** For errors carrying `err.type` from body-parser, return `err.status` (400 or 413) with a clear message.

**Consequences.** Clients get correct status codes, and the logs stop filling with errors caused by bad input.

<a id="adr-08"></a>
### ADR-08 — No rate limiting on sign-in or staff activation

**Severity:** Low · **File:** `apps/api/src/server.ts:25-29`, `apps/api/src/server.ts:46-49`

**Context.**
- better-auth's built-in limiter only turns on when `NODE_ENV=production`, and keeps its counts in process memory.
- `/api/staff/activate` has no limit, and every attempt runs a database transaction.
- Staff logins are predictable and passwords only need 8 characters.

Setup codes are 144-bit, so activation is a cost problem rather than a brute-force one.

**Decision.** Configure better-auth `rateLimit` with database storage and strict rules for `/sign-in/email`. Add a per-IP and per-staff-login limiter on `/staff/activate`.

**Consequences.** Online password guessing gets much slower. Limits have to be tuned so a busy warehouse behind one NAT isn't locked out.

<a id="adr-09"></a>
### ADR-09 — Staff access history omits custom-role assignments

**Severity:** Low · **Files:** `apps/api/src/modules/finance/ledger.ts:27`, `apps/api/src/modules/organization/models/staff.ts:40`, `apps/api/src/modules/organization/routes/access.ts:117`, `apps/api/src/modules/organization/models/access-history.ts:6-9`

**Context.** Role assignment is logged through the finance `audit()` helper, which prefixes every action with `finance.`. The stored action is therefore `finance.access.member.assigned`, which isn't in the access-history action list.

**Impact.** The Owner's **Members → Access history** never shows anyone being moved onto or off a custom role.

**Decision.** Log access events through an organization-level audit helper, or add the prefixed action to the history query and map it to readable role labels.

**Consequences.** Staff history becomes complete. Existing rows can be picked up with a query change and need no migration.

---

## Web and UX

<a id="adr-10"></a>
### ADR-10 — Single-page app with no URLs

**Severity:** High · **File:** `apps/web/src/app/page.tsx:35-87`

**Context.** All navigation, including document detail (receipt, order, invoice), is `useState` with a hand-written history stack. There are no routes and no search params.

**Impact.**
- Refreshing the page always returns to the home tab.
- An invoice or order can't be bookmarked, shared or opened in a new tab.
- The browser Back button leaves the app.
- Screens show two back controls side by side (screenshot 41: "Back" and "Back to Billing").

**Decision.** Move to App Router segments, for example `/[org]/inventory/receipts/[id]` and `/[org]/billing/[docId]`, or at minimum put the tab and id in search params. Remove the custom history stack.

**Consequences.** Deep links, Back/Forward and refresh all work. This is a sizeable refactor of `page.tsx` and needs to be done one view at a time.

<a id="adr-11"></a>
### ADR-11 — Irreversible postings have no confirmation

**Severity:** High · **Files:**
- `apps/web/src/views/inventory/Receipts.tsx:218-229`
- `apps/web/src/views/inventory/Transfers.tsx:145`
- `apps/web/src/views/inventory/Issues.tsx:155`
- `apps/web/src/views/finance/Finance.tsx:788-801`, `:823-835`, `:860-866`
- `apps/web/src/views/finance/Valuation.tsx:384-394`

**Context.** "Post receipt", "Post transfer", "Post issue", "Issue invoice", "Submit to authorised live IRP", "Post billed dispatch" and "Close valuation" all run on a single click. A confirm pattern already exists for less risky actions (`CancelDraft.tsx`, `window.confirm` in `Warehouses.tsx:36` and `Setup.tsx:112`).

**Impact.** One misclick posts stock, issues a legally registered tax invoice, or closes a period. Undoing it takes a reversal or credit note, or isn't possible at all.

**Decision.** Add a confirm step that summarises the effect (quantities, warehouse, amount, Live vs Sandbox, "cannot be undone") for every posting, issue and close action.

**Consequences.** Adds one extra click per posting, which is normal practice for ERP posting.

<a id="adr-12"></a>
### ADR-12 — Some Finance buttons can be double-submitted

**Severity:** Medium · **Files:** `apps/web/src/views/finance/Finance.tsx:882`, `:904`, `:935`, `apps/web/src/views/sales/Intake.tsx:398`

**Context.** These submit buttons have no `disabled={write.isPending}`, unlike every other form in the same files.

**Impact.** A double click sends two requests, which shows a confusing conflict error at best.

**Decision.** Add `disabled={write.isPending}` to these buttons. A shared `<SubmitButton>` would prevent this class of bug.

**Consequences.** Trivial change. No downside.

<a id="adr-13"></a>
### ADR-13 — Finance shows false empty states while loading

**Severity:** Medium · **File:** `apps/web/src/views/finance/Finance.tsx:31`, `:56`, `:153`, `:161`

**Context.** `list = docs.data ?? []` is rendered with no pending check. Only the error branch is handled.

**Impact.** On every visit users briefly see "No posted invoices or bills." and "Awaiting reconciliation (0)", which looks like data loss.

**Decision.** Render a loading state while `docs.isPending`, and show the empty copy only once data has loaded.

**Consequences.** Trivial change. The same pattern should be checked in the other views.

<a id="adr-14"></a>
### ADR-14 — Timestamps mix org timezone and browser timezone

**Severity:** Medium · **Files:**
- Correct (org timezone): `Receipts.tsx:272`, `Issues.tsx:181`, `Transfers.tsx:170`, `Sales.tsx:549`
- Browser timezone: `Finance.tsx:776`, `:948`, `Roles.tsx:94`, `StoreComparison.tsx:32`
- Raw ISO string: `Valuation.tsx:378`
- Browser-local cutoff input: `Valuation.tsx:101`, `:200`

**Context.** Some screens format times in the organization's time zone and others in the browser's, with no zone label. The valuation evidence cutoff is read as browser-local time.

**Impact.** Auditors and remote staff see times that disagree between screens. The valuation cutoff moves depending on the viewer's machine.

**Decision.** Use one shared `formatDateTime(value, org)` with `timeZone: org.timezone, timeZoneName: "short"`, and interpret `datetime-local` inputs in the org timezone.

**Consequences.** Times are consistent and auditable.

<a id="adr-15"></a>
### ADR-15 — Valuation table is unreadable on narrow screens

**Severity:** Medium · **Files:** `apps/web/src/views/finance/Valuation.module.css:28-30`, `apps/web/src/views/finance/Valuation.tsx:277-285`

**Context.** `.report { overflow-wrap: anywhere }` sets the table cells' minimum width to one character, so the table squeezes instead of scrolling inside `.tableScroll`.

**Impact.** Screenshot 53a shows "FIFO", "600.00" and the headers broken one character per line.

**Decision.** Use `overflow-wrap: normal` and `white-space: nowrap` on numeric cells, and give the table a `min-width` so it scrolls horizontally.

**Consequences.** CSS-only fix.

<a id="adr-16"></a>
### ADR-16 — Internal IDs shown instead of names or references

**Severity:** Medium · **Files:** `apps/web/src/views/inventory/StockControls.tsx:91`, `apps/web/src/views/finance/Valuation.tsx:366`, `:378`, `apps/web/src/views/finance/Finance.tsx:844`

**Context.** "Posted by" shows `actorId`. Close notices show raw `sourceId` values (screenshot 53a: `cmx1nz59603z1ddftsxovtayg`). `closedBy` is an id, and the registration payload is shown as raw `JSON.stringify`.

**Impact.** Users can't tell who posted an entry or which document is blocking a close.

**Decision.** Return actor names and document references from the API, and render each source as a link (see ADR-10).

**Consequences.** Small API changes to include display fields.

<a id="adr-17"></a>
### ADR-17 — Navigating away silently discards form input

**Severity:** Medium · **File:** `apps/web/src/app/page.tsx:62-66`, `:142`. Also the Finance entry, Sales and Purchasing order forms.

**Context.** `setTab` skips the history push when leaving the "Receive", "New transfer" and "New issue" forms. Any sidebar click or org switch unmounts an open form, and the forms are uncontrolled (`defaultValue`).

**Impact.** A half-entered receipt or order is lost with no warning, and Back can't bring it back.

**Decision.** Track dirty state. Prompt "Discard changes?" on in-app navigation and register `beforeunload`. Optionally keep drafts in `sessionStorage`.

**Consequences.** Prevents data-entry loss. Needs a small form-state abstraction.

<a id="adr-18"></a>
### ADR-18 — Remount keys reset view state

**Severity:** Medium · **File:** `apps/web/src/app/page.tsx:162-168`, `:327`

**Context.**
- `<Inventory key={JSON.stringify([sku, warehouse, cutoff])}>` remounts the whole view on every filter change.
- The workspace shows "Loading inventory…" until the catalog loads, even on Billing or Reports.
- Editing a role (the `accessRole.revision` key) resets all navigation.

**Impact.** Users lose open panels, scroll position and inputs. Finance-only users wait for an inventory request they don't need.

**Decision.** Pass filters as props instead of keys, and gate only the views that need the catalog.

**Consequences.** Faster, steadier navigation.

<a id="adr-19"></a>
### ADR-19 — Monolithic Finance component with a shared mutation

**Severity:** Medium · **File:** `apps/web/src/views/finance/Finance.tsx` (957 lines; `DocumentView` alone is about 560 lines and shares one `useWrite` at `:410`)

**Context.** Invoice editing, GST registration, the IRP flow, reconciliation, dispatch, PDF export and the audit trail all share one mutation.

**Impact.** One action's error appears under every section (`:937`), and one pending request disables unrelated buttons. The file is hard to test or change. `Purchasing.tsx` (621 lines), `Reports.tsx` (606) and `Sales.tsx` (572) have the same problem.

**Decision.** Split the file into focused components (`InvoiceRegistration`, `Reconciliation`, `Dispatch`, `PostingHistory`, …), each with its own mutation.

**Consequences.** Errors and pending states are scoped to the action that caused them, and each piece can be tested on its own.

<a id="adr-20"></a>
### ADR-20 — Jargon-heavy labels on high-stakes actions

**Severity:** Low · **Files:** `apps/web/src/views/finance/Finance.tsx:798`, `:866`, `:873-876`, `:904`, `apps/web/src/views/finance/Valuation.tsx:358`, `apps/web/src/app/page.tsx:152`

**Context.** Labels include "Submit to authorised live IRP", "Record confirmation and permit retry" and "Sources for changes to closed entries". The nav item says "Valuation & margin" but the page heading says "Inventory at cost".

**Decision.** Use plain-language labels with helper text, add a visible Live/Sandbox badge, and make nav labels match page titles.

**Consequences.** Operators who aren't accountants can tell what an action does and whether it is live.

<a id="adr-21"></a>
### ADR-21 — README setup and tests are tied to one machine; no CI

**Severity:** Low · **Files:** `README.md:34-37`, `README.md:78-86`, no `.github/workflows`

**Context.**
- The README tells readers to start a "prepared" private PostgreSQL cluster at `.local/postgres` on port 55439. A fresh clone doesn't have one.
- Running the tests needs Node, Playwright, a Python venv with pytest, two hand-started servers on custom ports and a manually run Prisma migrate.
- There is no CI, so `npm run check` and the test suites only run when someone remembers to.

**Decision.**
- Ship a `docker-compose.yml` for Postgres.
- Add `npm run setup` and `npm run test:all` scripts that start the servers and run both suites.
- Move machine-specific steps into a maintainer notes section.
- Add a GitHub Actions workflow that runs typecheck, build and the tests against a service container.

**Consequences.** A new contributor can go from clone to green tests with documented commands, and regressions are caught on every PR.

---

## Checked and not an issue

- **Tenant isolation:** every id-only `update` or `findUnique` that was traced runs after an org-scoped lookup or lock. No cross-org access was found.
- **Webhook signatures:** HMAC over the raw body, constant-time compare, and the Shopify shop domain is checked.
- **WooCommerce SSRF:** resolved addresses must be public unicast, IPv4-mapped, NAT64 and 6to4 forms are rejected, the address is pinned while TLS is verified, and redirects aren't followed.
- **Custom-role module resolution for reports:** report sub-routers mount under `/sales`, `/finance`, `/inventory` and `/purchasing`, so `req.baseUrl` resolves correctly.
- **Money arithmetic:** `Prisma.Decimal` is used throughout posting, with explicit `toDecimalPlaces(2)` rounding.
- **Stale UI cache:** `useWrite` invalidates the whole org query key on every successful write. That over-fetches but never leaves stale data.
