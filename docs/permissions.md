# Organization roles and permissions

Use this matrix when assigning staff roles or testing access. Each grant applies within the selected organization. The API checks the user's current membership when handling the request.

| Action | Owner | Admin | Operator |
|---|:---:|:---:|:---:|
| View inventory balances, movements, source documents and stock control history | Yes | Yes | Yes |
| Create a product and SKU | Yes | Yes | Yes |
| Create and edit drafts, and post receipts, issues and transfers | Yes | Yes | Yes |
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

- A completed physical count closes that SKU and warehouse through its effective date. Even an Owner must use a later open date for a correction.
- Warehouse deactivation requires zero stock for every SKU, no open receipt, issue or transfer drafts involving the location, and at least one other active warehouse.
- A posted reversal preserves the original movement and links the correcting movement to it. Both legs of a transfer reverse together.
- Removing staff access preserves the identity on earlier postings and access events. Only the Owner can review staffing events under **Members → Access history**.

The implementation defines the grants and target-role checks. The M2 plan records the decisions and acceptance cases. [API grants](../apps/api/src/http.ts) · [Staff setup and reset](../apps/api/src/modules/organization/models/staff.ts) · [Role changes and removal](../apps/api/src/modules/organization/models/organizations.ts) · [M2 stock control rules](plan.md#m2-warehouse-control-rules)
