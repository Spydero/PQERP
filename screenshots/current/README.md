# PQERP end-to-end walkthrough

**7 December 2026 · 149 screenshots across 14 workflows** · [Application revision 413d62f](https://github.com/Spydero/PQERP/commit/413d62f3e07757a36254b253eb3db0d525d11bb1)

Open a chapter to follow the screens in order. Select an image for its original resolution. For procurement, start with [policy to delivery](replenishment/README.md), then [review overlapping drafts](replenishment-review/README.md).

| Chapter | Screens |
|---|---:|
| [1. Account, catalogue and warehouses](setup/README.md) | 8 |
| [2. Receive and trace stock](receipts/README.md) | 8 |
| [3. Opening balances, counts and corrections](stock-controls/README.md) | 7 |
| [4. Issues, transfers and warehouse history](issues-transfers/README.md) | 14 |
| [5. Staff, permissions and approvals](access/README.md) | 15 |
| [6. Purchase orders and supplier returns](purchasing/README.md) | 10 |
| [7. Sales, allocation and returns](sales/README.md) | 9 |
| [8. Billing, tax and supplier settlement](billing/README.md) | 15 |
| [9. Cash, approvals and reconciliation](cash/README.md) | 8 |
| [10. Inventory valuation and margin](valuation/README.md) | 8 |
| [11. Inventory, sales and finance reports](reports/README.md) | 13 |
| [12. Commerce intake and reporting](commerce/README.md) | 9 |
| [13. Replenishment from policy to delivery](replenishment/README.md) | 16 |
| [14. Two warehouses and overlapping drafts](replenishment-review/README.md) | 9 |

## Reading the evidence

These are fresh Chromium captures from the local PQERP application. The running production build used the same application sources as the linked revision. Screens span separate synthetic organisations and repeated runs. Names, dates, references and balances belong to each scenario. Alternative outcomes such as receiving and cancelling the same remainder use independent orders.

The reusable Northstar Stationery owner has the completed PO-1101 example and the two-warehouse review scenario. Other chapters use purpose-built test accounts. Credentials stay outside Git. The registration form illustrates a synthetic address. Webhook receiving addresses are masked.

## Verification and limits

All 30 browser scenarios passed with capture points added to temporary copies of the [browser tests](../../tests). Selected scenarios were repeated for additional screens. Some steps use authenticated API setup, confirmation or delivery. Loading and retry examples use simulated failures. The screenshots show observable states, including intermediate forms where no submission is claimed.

Mobile examples use narrow browser viewports. Coverage includes the main application workflows and selected exceptions. It does not cover every field combination, physical devices, external administration screens or live provider transactions. The [earlier walkthrough](../README.md) retains historical integration and acceptance evidence. See the [M11 record](../../docs/m11-replenishment-and-procurement-planning.md#verification-and-release-record) for formal verification.

## Refreshing the gallery

Use the [isolated verification setup](../../README.md#verification) and synthetic records. Follow each chapter’s actions in the app, wait for the described state and capture the actual page. Preserve intentional loading and error examples. Check visible credentials, addresses, narrow layouts and links before publishing. The older walkthrough capture flags target the parent folder. Keep those historical files separate.
