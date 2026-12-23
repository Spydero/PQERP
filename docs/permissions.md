# Organization roles and permissions

**M11 replenishment.** Replenishment, including combined evidence, supplier settings visibility and History, requires all three of `inventory.view`, `sales.view` and `purchasing.view`. A named role also needs `inventory.stockControl` to change policies, preferences or supplier rules, and `purchasing.draft` to submit a worksheet. Preset Owner and Admin can do both. Preset Operator can prepare drafts and cannot change policies. Each request checks current membership. History can include unit prices and buyer notes. No extra catalogue, Finance or confirmation authority is granted. Existing single-module routes remain independently scoped. [M11 verification](m11-replenishment-and-procurement-planning.md#verification-and-release-record)

**Inventory access · M10.** Inventory viewing includes the stock selector and movement history. The selector exposes only the SKU ID, code, unit and product name. Catalogue access remains separate. Creating SKUs, preparing stock documents and posting them each require their corresponding grants. [M10 checks](m10-inventory-and-webhooks.md#acceptance-record)

The matrix describes presets. A named role with inventory and returns viewing can use `returns.returnApproval` to authorise or cancel unused returns from a receipt or issue. Physical posting requires `returns.post`. Held-stock disposal and reviewed count overrides remain restricted to Owner/Admin. Only the Owner sees Members access history, including named role assignments. [M9 verification](m9-review.md#local-verification)

Use this matrix when assigning staff roles or testing access. Each grant applies within the selected organization. The API checks the user's current membership when handling the request.

The [Fieldstone rehearsal](m8-acceptance.md#opening-ledger-and-cutover) exercised separate Operations and Finance roles. Operations could review intake and was denied confirmation. A distinct Admin approved the transfer and Finance matched the evidence. Live reviewer assignments remain a merchant decision.

| Action | Owner | Admin | Operator |
|---|:---:|:---:|:---:|
| View inventory balances, movements, source documents and stock control history | Yes | Yes | Yes |
| View Billing, outstanding balances, invoice prints, receipt matching, Cash & Bank, Cash Flow and source records | Yes | Yes | Yes |
| View and export management inventory cost and margin | Yes | Yes | No |
| Finalise organisation valuation through a date | Yes | Yes | No |
| Prepare Finance drafts and select reserved quantities for a dispatch invoice | Yes | Yes | Yes |
| Configure invoicing, seller registrations, tax codes, SKU classification, price and rounding defaults | Yes | Yes | No |
| Activate live invoices or change a live invoice series or cutover | Yes | No | No |
| Manage named roles, assignments and approval rules | Yes | No | No |
| Independently approve or reject another preparer’s covered draft | Yes | Yes | No |
| Match posted cash evidence and correct a match with a reason | Yes | Yes | No |
| Confirm legacy price basis, correct proposed tax with a reason, issue or post billing documents | Yes | Yes | No |
| Post the exact issued dispatch, including a later actual dispatch date | Yes | Yes | Yes |
| Post opening balances, receipts, supplier payments, expenses and internal transfers | Yes | Yes | No |
| Post a customer or supplier refund against cash owed on a credited source | Yes | Yes | No |
| Submit or reconcile IRP registration, record provider absence confirmation, resolve fully credited dispatch | Yes | Yes | No |
| Create a product and SKU | Yes | Yes | Yes |
| Create and edit drafts, and post receipts, issues and transfers | Yes | Yes | Yes |
| Submit a documented PO arrival after a same-date count | Yes | Yes | Yes |
| Approve or reject a post-count PO arrival | Yes | Yes | No |
| Create customers and draft sales orders, view fulfillment, post shipments from reserved lines | Yes | Yes | Yes |
| Authorize a customer or supplier return, cancel an unused authorization, write off held units | Yes | Yes | No |
| View returns, receive authorized customer returns, release inspected goods, dispatch authorized supplier returns | Yes | Yes | Yes |
| Confirm sales orders, allocate available stock or cancel outstanding sales quantities | Yes | Yes | No |
| View suppliers, purchase orders, delivery lines and linked receipts | Yes | Yes | Yes |
| Add suppliers, prepare purchase order drafts and post deliveries against confirmed orders | Yes | Yes | Yes |
| Confirm a purchase order or cancel its outstanding quantities with a reason | Yes | Yes | No |
| Cancel a draft with a reason | Yes | Yes | No |
| Post an opening balance, physical count or signed stock adjustment | Yes | Yes | No |
| Reverse a posted stock movement with a reason | Yes | Yes | No |
| Create or rename a warehouse and view its name history | Yes | Yes | No |
| Deactivate or reactivate a warehouse | Yes | Yes | No |
| View organization members | Yes | Yes | No |
| Create an Operator, reset their staff password or remove their access | Yes | Yes | No |
| Create an Admin, reset their staff password or remove their access | Yes | No | No |
| Promote an Operator to Admin or demote an Admin to Operator | Yes | No | No |
| View staff access history in Members | Yes | No | No |
| Change or remove the Owner through Members | No | No | No |
| Permanently delete a warehouse | No | No | No |

## Controls that apply to every role

- A completed physical count closes that SKU and warehouse through its effective date. Ordinary corrections require a later open date. For PO goods verified to have arrived after that count and excluded from it, Owner/Admin can approve the documented delivery on its actual date. A subsequent count still blocks posting.
- Warehouse deactivation requires zero stock for every SKU, no open receipt, issue or transfer drafts involving the location, no outstanding purchase or sales quantities (including drafts), no pending return authorizations or post-count arrivals, and at least one other active warehouse.
- A posted reversal preserves the original movement and links the correcting movement to it. Both legs of a transfer reverse together.
- A receipt matched to a posted supplier bill directs staff to its financial source and the linked return and credit workflow. Billed dispatch reversal requires a fully credited invoice and an audited resolution. A registered invoice also requires verified provider cancellation for this reversal path.
- Reversing an eligible order-linked receipt also reopens its fulfilled quantity. Previously cancelled units stay cancelled. Delivery retries require current posting permission.
- Removing staff access preserves the identity on earlier postings and access events. Only the Owner can review staffing events under **Members → Access history**.

The implementation defines the grants and target-role checks. The M2 plan records the decisions and acceptance cases. [API grants and membership checks](../apps/api/src/modules/organization/models/authorization.ts) · [Planning access](../apps/api/src/modules/replenishment/models/access.ts) · [Staff setup and reset](../apps/api/src/modules/organization/models/staff.ts) · [Role changes and removal](../apps/api/src/modules/organization/models/organizations.ts) · [M2 stock control rules](plan.md#m2-warehouse-control-rules)

Shipment reversals reopen the line and reserve up to the restored quantity available at that warehouse. Cancellation releases waiting demand first. A physical count can reveal a shortage against reservations. Resolve the shortage by replenishing or cancelling demand before spending the affected stock.

## Planned Roles & approvals workspace

**Decision · 28 November 2026.** Adopt one organisation-level workspace shared by Inventory, Purchasing, Sales and Finance. The table below records the original design. The workspace, role assignment and approval rules shipped. JSON role export and import remain planned. See [shipped access controls](#shipped-access-controls) for the permissions in effect.

| Tab | Planned behaviour |
|---|---|
| Members | Assign one role per person per organisation. Preview the actions that member can perform and the approval conditions that apply. Preserve the Owner membership and existing Admin delegation of Operator staffing. |
| Roles | Keep protected Owner, Admin and Operator presets. The Owner can copy an eligible preset, name a custom role and select actions grouped by business area. A copied role has its own identity. Renaming it preserves grants and history. Reserve Owner authority independently of the role name and exclude Owner-only grants from copied roles. |
| Approval rules | The Owner sets the transfer threshold and sole-owner exception. A separate Owner or Admin reviews staffed refunds, supplier payments and transfers covered by the threshold. Show who can change the policy. M4 defines the payment-specific defaults and checks the reviewed document version at posting. |

For example, the Owner can give a **Bookkeeper** permission to view invoices, draft supplier payments and reconcile bank entries. An Admin reviews and posts the supplier payment. A custom role receives only the actions the Owner selects. The pilot reserves refund posting for Owner/Admin.

**Administration and portability.** Use a visual options editor first. Only the Owner can grant Admin or equivalent authority, change the transfer threshold, or enable the sole-owner exception. Audit role definitions, assignments and policy changes with actor, time and the before/after values. Add versioned JSON export later, followed by validated import. Preview the effective permission changes and affected members before applying an import atomically. The editor and importer use the same server-side grants, protected-role restrictions and audit path.

**Acceptance.** Migrate existing memberships with their present access. Verify cross-organisation isolation, immediate enforcement after revocation, custom role renaming, and protection against granting Owner powers through copying or importing. Test equivalent changes through the editor and JSON import and verify that an invalid import leaves existing access intact.

The visual editor and role copying follow familiar accounting workflows. [Zoho Books custom roles](https://www.zoho.com/in/books/kb/users-and-roles/create-custom-roles.html) · [ERPNext role permissions](https://docs.frappe.io/erpnext/permissions) · [Business Central permission sets](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/upgrade/how-to--import-export-permission-sets-permissions)


### Shipped access controls

The Owner manages named roles under **Roles & approvals**. Copy Operator, the delegable actions from Admin, or an existing named role. Select view access for each business area where the role has actions. A named role may post customer receipts or reconcile evidence when explicitly granted. Built-in Owner and Admin retain refund and supplier-payment posting and review. Only the Owner manages named-role staff access and live activation, series or cutover. Changes take effect at the next API request, including in an existing session.

Staffed organisations need an independent Owner/Admin for supplier payments and refunds. The Owner may extend review to transfers at or above an amount in organisation currency. Sole-owner self-posting requires the enabled rule and exactly one member. The audit records use of the exception. JSON role export/import remains a future portability feature.

**M5 valuation.** Custom roles can grant `finance.valuationView` for report, source allocation and export access, or `finance.valuationClose` for preview and sign-off. Both require Finance workspace access. Close authority includes reading its preview. The API rechecks membership and effective permissions on every read, export and close retry.

## Reports

Reports, their summary counts, chart source rows and JSON exports use current membership in the selected organisation. Operations requires `inventory.view`, `purchasing.view` or `sales.view` for the corresponding report. Inventory readers can see a shortfall. The server includes incoming PO quantities and links only with purchasing view access. Editing or clearing a minimum uses `inventory.stockControl`. The minimum history uses `inventory.view`.

Cash, outstanding balances and reconciliation status use `finance.view`. Matching still requires the existing reconciliation grant. Company-wide valuation and margin reuse `finance.valuationView` or `finance.valuationClose`. Source documents enforce their own grants when opened. See the [M6 milestone](m6-dashboards-and-analysis.md).

## Commerce intake

Sales view opens the organisation's connections, source orders, dispositions and linked drafts. Built-in Owner and Admin can provision, pause, resume and rotate connections. Built-in Operator can correct mappings, reconcile missing orders, record a disposition or replay. Named roles use `sales.view` for the queue and `sales.draft` for these actions. Connection administration is reserved to built-in administrators.

Confirmation and allocation use `sales.salesApproval`. Dispatch uses `sales.post` and the existing billing controls. The store administrator puts a native WooCommerce connection’s one-time credential in the WooCommerce webhook Secret field. A signed sender can submit only to its own active connection. Shopify additionally requires an installation registered for the organisation and an identity check with that shop. [Operator instructions and acceptance](m7-acceptance.md)

WooCommerce comparison requires Sales view. Built-in connection administrators can request a read-only scan. Users with sales.members can test and replace the read credentials under Connection settings. The API returns the verification result and records the actor in the audit log. Commerce demand uses Sales view, store stock comparison also requires Inventory view, and commerce sales and payments also requires Finance view. The API applies these checks to summaries, details and exports.
