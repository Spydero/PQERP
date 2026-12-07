# PQERP

**7 December 2026 · [M11 replenishment and procurement planning](docs/m11-replenishment-and-procurement-planning.md#verification-and-release-record)** adds warehouse policies, supply and demand review, grouped purchase drafts and outstanding delivery tracking. The owner approved [PR #7](https://github.com/Spydero/PQERP/pull/7) for merge. Automated checks passed. The verification record distinguishes outstanding manual checks. The M8 production hold continues.

PQERP tracks an order from purchase and warehouse reservation through shipment, returns and billing. A warehouse can ship part of an order and keep the remaining units reserved. Finance can trace inventory costs back to the transactions behind each figure.

[Current walkthrough](screenshots/current/README.md) · [Earlier walkthrough](screenshots/README.md) · [Run locally](#run-locally) · [Verification](#verification) · [Release criteria](docs/m8-acceptance.md)

**Project status.** The examples use local data. Production release is on hold. WooCommerce has been exercised locally and Shopify has simulator coverage.

![A partially shipped sales order with the remaining quantity reserved](screenshots/36-partial-sales-shipment.png)

## How it works

The [Next.js interface](apps/web) talks to a [TypeScript and Express API](apps/api). Prisma maps the records in PostgreSQL. The [database workflow map](docs/database-workflows.md) follows a document through stock movements, payments and valuation.

### What happens if the store sends an order twice?

The importer checks signed deliveries, records incoming orders and creates sales drafts. Replaying an order should leave one draft. A separate recovery exercise restored a backup, replayed overlapping orders and reconciled the result against the source list.

In a **local WooCommerce test**, 75 simulated orders arrived over 15 minutes and another 20 arrived in the final minute. Across those 95 orders, the time from recorded receipt to import was 0.977 seconds at the 95th percentile and 1.020 seconds at the slowest. The [test record](docs/m8-acceptance.md) separates normal intake timing from recovery.

### Why check a webhook signature twice?

An invalid request used to wait behind a database lock before the API rejected it. Moving verification earlier raised a second question. What if the store rotates its key while an order is waiting? [Follow the fix and the test that initially skipped the failure](docs/webhook-locking-walkthrough.md).

### Where does an inventory cost come from?

The valuation reports compare FIFO and moving-average costs. Follow a figure back to the stock transactions in the [valuation walkthrough](screenshots/README.md#m5-valuation-and-margin) or inspect the [calculation rules](docs/m5-inventory-valuation.md).

## Run locally

Use Node.js 24, npm and PostgreSQL. The prepared workspace uses a restricted login for the API and separate owner credentials for migrations. From the repository root:

1. Copy `.env.example` to `.env`, enter the database connection URL, and set `BETTER_AUTH_SECRET` to a random value generated with `openssl rand -hex 32`. Keep the browser origin at `http://localhost:3000` for local development.
2. Install dependencies and apply the migration.

   ```sh
   npm ci
   npm run generate
   npm run migrate
   ```

3. Run `npm run dev:api` and `npm run dev:web` in separate terminals. Open [the local workspace](http://localhost:3000). Keep port 3000 on the development server so a production build can run while the workspace is open. Verification servers with a separate API port use their own build directory. Next.js proxies API and session requests to Express on loopback port 4100.

In the prepared local workspace the development database is already configured. To restart its private PostgreSQL cluster after a reboot, run:

```sh
pg_ctl -D .local/postgres -l .local/postgres.log -o '-p 55439 -h 127.0.0.1 -k /tmp' start
```

## Inventory walkthrough

Create an account and organization. Choose a currency, business time zone, and warehouse. Create a product and SKU, choose **Receive stock**, save a draft, and review its quantity, cost, date and reference. **Post receipt** records stock and audit history. Open **View stock movements** and select the source receipt to trace the balance. A date filter shows the closing balance based on received dates.

Under **Members**, enter the employee’s name and a unique staff login. Owners may create Admins or Operators, or assign an existing custom role during staff creation. Admins may create Operators. Select **Create staff account** and give the employee the displayed login and one-time setup code privately. Staff logins use 3–40 letters, digits, dots, underscores or hyphens and are case-insensitive.

For a first login, choose **Set up staff password** on the sign-in page. Enter the staff login, the code and a new password. The employee enters their assigned organization directly. On later visits choose **Sign in** and use the same login and password. Codes expire after 24 hours. **Reset staff password** ends current sessions and issues a replacement code. **Remove access** disables the staff credentials while preserving the employee’s historical posting attribution.

As Owner, open **Members → Access history** to review staffing actions, including changes affecting removed logins. Filter by staff or actor name or login. Times use the organization’s time zone. [Organization roles and permissions](docs/permissions.md) · [Staff history acceptance cases](docs/plan.md#staff-access-history)

As Owner or Admin, use **Inventory → Stock controls** to review and post an opening balance, physical count or signed adjustment for the selected SKU and warehouse. For an opening, enter the approved source record reference and unit cost. A count closes that SKU and location through the selected date. To correct a posting, use **Reverse** on its movement and enter the reason. Reversing a transfer posts both legs together.

If a warehouse was created by mistake, an Owner or Admin can rename or deactivate it under **Warehouses → Manage warehouse**. First transfer any remaining stock, post or cancel open stock drafts, and receive or cancel outstanding PO quantities. Keep one active warehouse. Use the **Inactive** filter to reactivate a location. To cancel an unposted document, open it, choose **Cancel draft**, and record the reason.

## Purchasing

Open **Purchasing**, add a supplier, then choose **New purchase order**. Select the receiving warehouse and enter each SKU, ordered quantity and agreed unit price. An Owner or Admin confirms the draft. For each packing slip, select **Receive items**, enter the quantities delivered, review the actual unit costs and choose **Post delivery**. The order shows the remaining units and links to each receipt. Use the same PO for later deliveries, including on the same open business date. At Main, post the day’s stock movements before the end-of-day count. A completed count closes that SKU at that warehouse through the count date, even when the variance is zero. If PO goods physically arrive after the count on that date, enter their actual local arrival time, packing slip and evidence, then choose **Submit arrival for review**. An Owner or Admin checks the goods were excluded from the count before approving the delivery. An Owner or Admin can close a short delivery with **Cancel outstanding** and a reason.

Open **Sales** to add a customer and create a sales order for one warehouse. An Owner or Admin confirms the order to reserve available stock. Use **Allocate available stock** after replenishment. Staff can use **Ship items** for a partial dispatch and open the linked issue from the shipment. An Owner or Admin can cancel outstanding quantities with a reason. Inventory shows the current on-hand, reserved and available quantities for the selected warehouse and SKU. Open a shipment’s linked issue or a PO delivery’s linked receipt to authorize a return. Staff receive uninspected customer goods into Returns Hold and release them after inspection. Available stock excludes held units.

Apply the purchasing migration as the migration owner and the table grants below before starting the updated API with a restricted login.

## Finance and reports

Open **Valuation & margin** to compare FIFO and moving average through a business date, inspect supplier cost evidence and review a valuation close. Under **Reports → Finance**, use a payment period for cash, a cutoff date for outstanding balances, or a reporting period for company-wide valuation and margin. **Cash reconciliation** shows the current matching status. **Reports → Operations** shows stock, sales fulfilment and incoming purchases. Select a summary, open its source and use **Back** to return to the report. [M4 Finance](docs/m4-finance.md) · [M5 valuation](docs/m5-inventory-valuation.md) · [M6 report definitions](docs/m6-dashboards-and-analysis.md)

## Verification

On startup the API checks every mapped table and column using its configured runtime login. If a workspace returns HTTP 503 with database guidance, identify the database used by **that API process**, run pending migrations with its migration owner and apply the runtime grants below. The API retries every five seconds and starts its commerce worker after the check succeeds. The PostgreSQL suite exercises startup against an incomplete schema and recovery after repair.

Run `npm run check` and `npm run build` from the repository root. For browser and database tests, use a separate PostgreSQL database. The tests create isolated organizations and inventory documents.

1. Configure a test environment file using the same keys as `.env.example` and the test database URL. Apply the migration using `node --env-file=.local/verify.env node_modules/prisma/build/index.js migrate deploy --schema apps/api/prisma/schema.prisma`.
2. Start the isolated API and web server in separate terminals:

   ```sh
   PQERP_API_PORT=4110 BETTER_AUTH_URL=http://localhost:3010 node --env-file=.local/verify.env --import tsx apps/api/src/server.ts
   PQERP_API_PORT=4110 npm run dev -w @pq/web -- -p 3010 -H 127.0.0.1
   ```

3. Install the Python test dependencies once and run the API tests, including replenishment:

   ```sh
   python3 -m venv .local/pytest-env
   .local/pytest-env/bin/pip install -r tests/requirements.txt
   PQERP_TEST_URL=http://localhost:3010 .local/pytest-env/bin/python -m pytest -q tests
   ```

   For M11 alone, replace the final `tests` argument with [`tests/test_replenishment.py`](tests/test_replenishment.py). These tests create synthetic organisations and post transactions. Use only the isolated test server.

   The M10 webhook lock test skips unless you enable it and point psql at the isolated API database. See the [M10 pytest instructions](docs/m10-inventory-and-webhooks.md#pytest-follow-up--7-december-2026).

4. Run `npx playwright install chromium`, then `PQERP_TEST_URL=http://localhost:3010 npx playwright test` for the browser workflow. Alternatively, set `CHROMIUM_PATH` to an installed Chromium executable.
5. Run `node --env-file=.local/verify.env --import tsx --test tests/*.integration.ts` for transaction rollback, the business-date boundary, competing postings and audit grants.

## Direct stock issues

From **Inventory**, choose **Issue stock**, enter the warehouse, SKU, quantity, effective date and reason, then save the draft. Review and post it from **Stock issue**. **Issues** lists saved drafts and posted documents. To trace a balance, open a negative movement in **Movement history**. Late issues use the organization’s business date and must leave every affected daily closing balance at or above zero. A direct issue records goods leaving tracked stock. It creates no sale, invoice, revenue or payment.

## Immediate transfers

As Owner or Admin, open **Warehouses** and add Showroom. With seven mugs in Main, choose **Transfer stock** from Inventory. Select Main as the source and Showroom as the destination, enter three mugs and save the draft. Review the date and both warehouses, then choose **Post transfer**. Main now shows four mugs and Showroom shows three. Open either signed movement to see the same transfer and posting event. Saved drafts are also available under **Transfers**. To rename a warehouse as Owner or Admin, open **Warehouses**, choose the location’s **⋯** button, edit its name and select **Save name**. Reopen **Manage warehouse** to see the name history.

### Audit privileges for deployment

Local development may use a database owner. In a deployment with audit protection, apply migrations as a separate owner and run the API with a dedicated non-owner PostgreSQL login. That login must have no elevated role memberships or ownership of the schema or audit table. The following example assumes a dedicated PQERP database with the default schema and a precreated login named `pqerp_app`. Run these grants after migrations as the database owner.

```sql
BEGIN;
GRANT USAGE ON SCHEMA public TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public."User", public."Session", public."Account", public."Verification",
  public."Organization", public."Member", public."Warehouse", public."Product",
  public."Sku", public."Receipt", public."Issue", public."Movement" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."GoodsReturn" TO pqerp_app;
GRANT UPDATE (status) ON TABLE public."GoodsReturn" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Customer", public."Shipment", public."ShipmentLine" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public."SalesOrder", public."SalesLine" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public."Transfer", public."PurchaseOrder", public."PurchaseLine" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."ArrivalReview" TO pqerp_app;
GRANT UPDATE (decision, reason, "deliveryId") ON TABLE public."ArrivalReview" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Supplier", public."Delivery", public."PurchaseReceipt" TO pqerp_app;
REVOKE ALL PRIVILEGES ON TABLE public."Audit" FROM PUBLIC, pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Audit", public."StockEntry" TO pqerp_app;
COMMIT;
```

Point the API’s `DATABASE_URL` at the restricted login. For local setup, place the migration owner’s `DATABASE_URL` in the ignored `.local/migrate.env` file with owner-only file permissions. `npm run migrate` reads that file when present. In deployed environments, provide the owner credentials to the migration process only. Repeat the audit-permission check after changing role grants or ownership. The commerce worker-interruption test creates, migrates and removes its own temporary database and needs CREATEDB on the isolated verification login. The PostgreSQL integration test creates a temporary role to verify the audit grants and requires role-creation privileges on the isolated verification database.

### Finance runtime grants

Apply these additional grants after the Finance migrations when using the restricted API login.

```sql
GRANT SELECT, INSERT, UPDATE ON "FinanceProfile", "FinanceDocument" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON "AccessRole", "CashMatch" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "FinanceReview" TO pqerp_app;
GRANT SELECT ON "ValuationAdjustment" TO pqerp_app;
GRANT SELECT, INSERT ON "ValuationClose" TO pqerp_app;
GRANT SELECT, INSERT ON "FinancePortion", "CashEntry", "TaxCode" TO pqerp_app;
```

Invoicing setup creates local verification invoices. For an authorised Clear sandbox test only, configure the server variables `PQERP_IRP_SANDBOX_ORG`, `PQERP_IRP_SANDBOX_GSTIN` and `PQERP_IRP_SANDBOX_TOKEN` for the onboarded test seller. Submission sends the issued B2B payload to the sandbox. After an uncertain response, retrieve the existing IRN from the provider and use Reconcile sandbox registration. Live onboarding and pilot decisions are tracked in the [Finance decision log](docs/m4-finance.md).

The separate Live GST profile requires the deployment's `PQERP_LIVE_INVOICE_ORG`, complete seller and buyer details and an accountant confirmation reference. For a confirmed, authorised live Clear connection, use `PQERP_IRP_LIVE_ORG`, `PQERP_IRP_LIVE_GSTIN` and `PQERP_IRP_LIVE_TOKEN`. A token is restricted to its configured organisation and comma-separated GSTIN list. Live and verification postings use separate organisations. The live submission action calls the production endpoint and can create a statutory record. The local acceptance suite uses no production credentials.

### Reports runtime grant

After applying the M6 migration, grant the application login access to the warehouse reporting settings.

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON "StockMinimum" TO pqerp_app;
```

### M11 Replenishment

Apply both 7 December migrations and grant the restricted API login access before startup. No existing SKU is automatically enabled. The startup schema probe includes all four new tables.

```sql
GRANT SELECT, INSERT, UPDATE ON "ReplenishmentPolicy", "SupplierConstraint" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "SupplierPreference" TO pqerp_app;
GRANT SELECT, INSERT ON "PlanningSubmission" TO pqerp_app;
```

Open Replenishment → Policies to enable a SKU at a warehouse. The worksheet creates ordinary Purchasing drafts. Existing confirmation and Finance controls continue unchanged. See the [purchase walkthrough](screenshots/current/replenishment/README.md) and [draft review](screenshots/current/replenishment-review/README.md), [access rules](docs/permissions.md) and [focused verification](docs/m11-replenishment-and-procurement-planning.md#verification-and-release-record).

### Commerce runtime grants

Apply after migration `202611300001_commerce_comparison` as the migration owner.

```sql
GRANT SELECT, INSERT, UPDATE ON "CommerceConnection", "CommerceMapping", "CommerceOrder" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON "CommerceScan" TO pqerp_app;
GRANT SELECT, INSERT ON "CommerceObservation", "CommerceEvent" TO pqerp_app;
```

## Project records

**M10 closed on 7 December 2026.** The owner accepted restricted inventory visibility and webhook locking after local verification. [Owner walkthrough and test results](docs/m10-inventory-and-webhooks.md#owner-acceptance). The M8 production hold continues.

PQERP tracks warehouse stock, purchasing, sales, returns, billing and cash. Finance can compare FIFO and moving-average costs and sign a valuation close. Operations and Finance reports link summary figures to the transactions behind them. [M5 valuation and margin](docs/m5-inventory-valuation.md) · [M6 reports and acceptance](docs/m6-dashboards-and-analysis.md) · [Standards and verification guide](output/pdf/pqerp-inventory-standards.pdf)

**M9 closed on 6 December 2026.** The owner accepted the fixes for request errors, staff history, Finance loading and delegated returns. [Test results and follow-up decisions](docs/m9-review.md#owner-acceptance). Production remains on hold.

Use the [roadmap](docs/plan.md) for milestone decisions, the [development change notes](docs/change-notes.md) for pilot findings and fixes, and the [database workflow map](docs/database-workflows.md) to trace a posting from its source document to stock, cash or valuation records.

M7 imports signed custom storefront, native WooCommerce and Shopify orders into Sales drafts. New connections import known SKUs for first-time buyers using the selected warehouse. Open the [verification and replay guide](docs/m7-acceptance.md), [v1 sender contract](docs/m7-webhook-v1.md) or [M8 pilot plan](docs/m8-pilot-and-release.md).

Configure WooCommerce read access under the store’s **Connection settings** in Sales intake. M7 implementation is complete locally. WooCommerce passed the Fieldstone walkthrough. Shopify has simulator coverage, and live checks for Shopify and other platforms using custom webhooks remain open. [M7 scope and verification](docs/m7-acceptance.md#milestone-close). The [commerce expansion plan](docs/m7-commerce-order-intake.md#stage-1-implementation-and-audit-plan) describes optional read-only WooCommerce reconciliation, demand and payment analysis, and stock comparison.

The isolated M8 Fieldstone WooCommerce rehearsal at Main is complete. It met the load and recovery targets and reconciled every source order. The owner will select the live pilot merchant separately. Production release is on hold. [M8 rehearsal evidence and release gates](docs/m8-acceptance.md)

### Screenshots

The [illustrated walkthrough](screenshots/current/README.md) covers setup, stock, orders, staffing and Finance. For reporting examples, open [M5 valuation and margin](screenshots/README.md#m5-valuation-and-margin) or [M6 dashboards and analysis](screenshots/README.md#m6-dashboards-and-analysis).

## License

PQERP is licensed under the [MIT License](LICENSE). Third-party dependencies retain their respective licenses.
