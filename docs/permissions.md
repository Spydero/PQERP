# Organization roles and permissions

Use this matrix when assigning staff roles or testing access. Each grant applies within the selected organization. The API checks the user's current membership when handling the request.

| Action | Owner | Admin | Operator |
|---|:---:|:---:|:---:|
| View inventory balances, movements, source documents and stock control history | Yes | Yes | Yes |
| View Billing, outstanding balances, invoice prints, receipt matching, Cash & Bank, Cash Flow and source records | Yes | Yes | Yes |
| Prepare Finance drafts and select reserved quantities for a dispatch invoice | Yes | Yes | Yes |
| Configure invoicing, seller registrations, tax codes, SKU classification, price and rounding defaults | Yes | Yes | No |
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

The implementation defines the grants and target-role checks. The M2 plan records the decisions and acceptance cases. [API grants](../apps/api/src/http.ts) · [Staff setup and reset](../apps/api/src/modules/organization/models/staff.ts) · [Role changes and removal](../apps/api/src/modules/organization/models/organizations.ts) · [M2 stock control rules](plan.md#m2-warehouse-control-rules)

Shipment reversals reopen the line and reserve up to the restored quantity available at that warehouse. Cancellation releases waiting demand first. A physical count can reveal a shortage against reservations. Resolve the shortage by replenishing or cancelling demand before spending the affected stock.
