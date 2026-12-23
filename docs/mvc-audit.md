# MVC audit · 23 December 2026

The [roadmap](plan.md#mvc-structure) assigns HTTP registration to routes, request handling to controllers and data access to models. Five API areas mixed these responsibilities. Finance already had a flat router in M4 (`152d382`). Replenishment shipped its combined router in M11 (`1a6a881`). Both predate the Node 24 upgrade. The project records give no reason for an exception. The previous tests checked behaviour without enforcing the layout.

## Findings and changes

| Area | Finding | Change |
|---|---|---|
| Replenishment | The router checked planning permissions and read Audit directly. | [Routes](../apps/api/src/modules/replenishment/routes/index.ts) delegate all five actions. The [controller](../apps/api/src/modules/replenishment/controllers/replenishment.ts) calls the [planning access rules](../apps/api/src/modules/replenishment/models/access.ts) before each operation. The [history model](../apps/api/src/modules/replenishment/models/history.ts) scopes events by organisation. Planning, supplier and purchase rules remain in their existing models. |
| Organization | The access router queried roles, updated members and saved approval settings. Startup handled staff activation input. | [Access model](../apps/api/src/modules/organization/models/access.ts) owns queries, locks and audit writes. The [staff router](../apps/api/src/modules/organization/routes/staff.ts) dispatches activation to the organization controller after the existing origin check and before session lookup. |
| Finance | Setup, document balances and cash flow queries lived in route handlers. | [Setup](../apps/api/src/modules/finance/models/setup.ts) and [document reads](../apps/api/src/modules/finance/models/documents.ts) use the existing request transaction. Valuation remains a shared model library exposed through Finance. |
| Commerce | One file handled raw webhooks, authentication, transactions, store settings and order recovery. | The router retains the raw body parser. The [controller](../apps/api/src/modules/commerce/controllers/webhooks.ts) handles HTTP responses. The [model](../apps/api/src/modules/commerce/models/webhooks.ts) verifies before locking and checks the locked installation again before writing. |
| Reports | The route factory parsed queries, chose permissions and read minimum history. | The [controller](../apps/api/src/modules/reports/controllers/reports.ts) handles filters and permissions, including margin access. A model reads minimum history. The same router registers detail, export and summary paths. |

Catalog, Inventory, Purchasing, Returns and Sales already separated their handlers. The web entry composes views, including Commerce within Sales and Valuation within Finance. The audit found no direct Prisma or API source imports in web code. No web files, dependencies, database schema, migrations or grants changed.

## Where a request runs

1. The router selects the handler. For example, the Replenishment router maps the drafts POST to the drafts controller under Inventory.
2. The [HTTP helper](../apps/api/src/http.ts) extracts the user and organisation, identifies report reads and calls the [authorization model](../apps/api/src/modules/organization/models/authorization.ts). This model locks the membership and applicable custom role in the transaction used for the operation. It retains repeatable reads for reports and serializable transactions with bounded retries for valuation.
3. The drafts controller checks planning access before handing input to the [procurement model](../apps/api/src/modules/replenishment/models/procurement.ts). That model verifies the reviewed evidence and creates the purchase drafts. The HTTP helper sends the result after commit.
4. Public webhook deliveries use a separate path. The controller extracts raw bytes and selected headers. The model receives plain values, checks the connection, distinguishes a WooCommerce activation ping from an order and verifies signatures. The controller maps the outcome to HTTP 200 or 202.

The [shared domain definitions](../apps/api/src/domain.ts) supply the Prisma client, transaction context, common validation, errors and after-commit callbacks. Models no longer import the HTTP helper. The architecture tests reject the original flat modules and the original direct Prisma dependency in the HTTP helper when run against the baseline.

## Acceptance record

Local working tree `codex/mvc-audit` based on `1982ba4`, 23 December 2026. The SHA-256 of the ordered TypeScript file checksums for API source and tests is `6a0c8e25683fb19b9efafbb26b565dc2c8358b3cea1de404fc4bdbece49eadf3`.

- Compared Express registrations across the five affected areas against the baseline, including the public hook and expanding report paths. All 88 method and path entries matched in order. All 87 scoped entries retained permission names and timeout values. This comparison checks registration metadata. Workflow tests cover response behaviour.
- Local macOS arm64, Node 24.24.0, PostgreSQL 18.6, Python 3.13 and Chromium. Installed locked packages, generated Prisma, built Next.js and type-checked both apps. Applied migrations and runtime grants to fresh local databases. HTTP and browser checks used the restricted application role.
- The [architecture tests](../tests/architecture.test.ts) run in the existing CI Node test step. They check module directories, common direct database access, inline handlers, dependency direction and web imports. Static checks cannot establish whether every business rule lives in the right layer. Review permission order, transaction boundaries and return values when moving code.
- Run the architecture checks alone with `node --import tsx --test tests/architecture.test.ts`. An initial parent-node check failed because the parser omitted parent links. Enabling those links fixed the test. All 39 Node and database checks passed on a fresh rerun. The final run passed all 39 Node and database checks, 84 HTTP tests and 45 Playwright tests, for 168 passing checks. The new [staff route test](../tests/staff-routing.spec.ts) targets Express directly to check exact path matching, other methods and origin rejection without Next.js redirects.

Hosted CI and review are pending. No live store or production database was used. The [M8 production hold](m8-acceptance.md) and [M11 manual checks](m11-replenishment-and-procurement-planning.md#verification-and-release-record) remain in effect.
