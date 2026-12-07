# PQERP screenshot walkthrough

Start with the [current end-to-end gallery](current/README.md), including [replenishment](current/replenishment/README.md). This earlier collection remains available for historical references and acceptance evidence.

The screenshots predate the new Finance loading and retry messages. Return actions depend on the assigned grants. Members history now includes custom assignments. The existing posted examples remain valid. [M9 verification](../docs/m9-review.md#local-verification)

The opening Northstar Stationery walkthrough follows two SKUs through stock posting and staffing. Later walkthroughs use isolated Finance and reporting organisations and the populated local demo. Dates on stock documents are business dates. Jump to [Finance](#finance), [M5 valuation and margin](#m5-valuation-and-margin), [M6 dashboards and analysis](#m6-dashboards-and-analysis) or the [completed M8 Fieldstone rehearsal](#m8-fieldstone-rehearsal--30-november-2026).

The inventory examples show a user with write access. Restricted viewers can select SKUs, including zero balances, without seeing unavailable creation actions. [M10 verification](../docs/m10-inventory-and-webhooks.md#acceptance-record)

## Account and setup

### 01. Sign in

Entry point for owners and provisioned staff.

![Sign in](01-sign-in.png)

### 02. Register the owner

Mira creates a personal account with a demonstration email.

![Register the owner](02-owner-registration.png)

### 03. Create the organization

Northstar starts with Main, INR and the Kolkata business time zone.

![Create the organization](03-organization.png)

### 04. Set up warehouses

Showroom receives transfers. Overflow is an unused location for the closure example.

![Set up warehouses](04-warehouses.png)

### 05. Create the catalog

Both products are stocked in individual units.

![Create the catalog](05-catalog.png)

## Receive, transfer and issue mugs

### 06. Enter the delivery

Seven blue mugs received at Main for INR 125 each.

![Enter the delivery](06-receipt-entry.png)

### 07. Save the receipt draft

The delivery is saved and ready to post.

Cancel draft sits below the posting and editing actions with a separate gap. See the [320-pixel layout](07-draft-actions-320.png) and the [historical layout](07-receipt-draft.png).

![Current receipt actions in a separate synthetic fixture](07-draft-actions-1280.png)

### 08. Post the receipt

The document records its source and posting history.

![Post the receipt](08-receipt-posted.png)

### 09. Review the transfer draft

Move three of the seven mugs from Main to Showroom.

![Review the transfer draft](09-transfer-draft.png)

### 10. Post the transfer

One transfer document identifies both warehouse movements.

![Post the transfer](10-transfer-posted.png)

### 11. Verify Main

Main has 4 mugs after the −3 movement.

![Verify Main](11-transfer-source.png)

### 12. Verify Showroom

Showroom has 3 mugs after the +3 movement. Both links open the same transfer.

![Verify Showroom](12-transfer-destination.png)

### 13. Issue a display sample

A one-unit issue removes a mug from Main for display.

![Issue a display sample](13-issue-posted.png)

### 14. Review a reversal

The reversal applies to both transfer movements.

![Review a reversal](14-transfer-reversal.png)

### 15. Trace the correction

Main has 6 mugs. The original transfer and its linked reversal remain visible.

![Trace the correction](15-reversal-posted.png)

## Notebook counts and corrections

### 16. Review opening stock

Enter 10 notebooks at INR 45 each against the approved opening record.

![Review opening stock](16-opening-balance.png)

### 17. Review the physical count

Expected 10, observed 8, variance −2.

![Review the physical count](17-count-review.png)

### 18. Check the count cutoff

An adjustment dated on the count day is refused. Main still has 8 notebooks.

![Check the count cutoff](18-closed-date.png)

### 19. Post on an open date

The +1 correction on 13 November brings Main to 9 notebooks.

![Post on an open date](19-adjustment-posted.png)

### 20. Cancel a duplicate draft

Cancellation retains the reason and creates no stock movement.

![Cancel a duplicate draft](20-cancelled-draft.png)

## Warehouse lifecycle

### 21. Rename a location

Name history records the change from Overflow to Annex.

![Rename a location](21-warehouse-history.png)

### 22. Deactivate the unused location

Annex is retained in the inactive directory.

![Deactivate the unused location](22-inactive-warehouse.png)

### 23. Reactivate the location

Annex is available again in the active directory.

![Reactivate the location](23-reactivated-warehouse.png)

## Staff provisioning and access history

### 24. Create an Admin

Mira creates Dev as an Admin. The Owner can change roles and open access history.

![Create an Admin](24-owner-members.png)

### 25. Activate a staff login

Dev uses the one-time setup code and chooses a password to enter the existing organization. The code is masked.

![Activate a staff login](25-staff-first-login.png)

### 26. Delegate Operator onboarding

Dev creates Nila as an Operator. This view shows the Admin’s staffing actions.

![Delegate Operator onboarding](26-admin-members.png)

### 27. Sign in as the Operator

Nila reaches the existing workspace with routine inventory actions.

![Sign in as the Operator](27-operator-workspace.png)

### 28. Review staff access history

The Owner can trace Nila’s creation, activation, promotion, demotion, password reset and removal.

![Review staff access history](28-staff-history.png)

## Purchasing

A fresh Northstar workspace starts with an empty Main warehouse. The final screenshot shows a separate run of the same order.

### 29. Add the supplier

Riverbend Supply is available for orders in Northstar Stationery.

![Supplier directory](29-purchasing-supplier.png)

### 30. Prepare the order

PO-1042 assigns both lines to Main. Mira orders 10 mugs at INR 125 and 5 notebooks at INR 45. Confirmation leaves both balances at zero.

![Multi-line purchase order entry](30-purchase-order-entry.png)

### 31. Receive the first packing slip

RB-201 delivers six mugs and all five notebooks. Mira reviews the actual inventory cost for each line and posts one delivery.

![Two-line delivery entry](31-delivery-entry.png)

### 32. Review the outstanding quantities

Main holds six mugs and five notebooks. Four mugs remain outstanding. Both receipts are accessible under RB-201.

![Partially received purchase order](32-partially-received.png)

### 33. Receive the final four mugs

RB-208 closes PO-1042. Each receipt opens its stock movement, and the movement's receipt links back to the delivery and order line.

![Closed purchase order with both deliveries](33-closed-purchase-order.png)

### 34. Cancel a short delivery

In the alternate run, Mira cancels the four outstanding mugs and records the supplier's reason. Main still holds six mugs and five notebooks.

![Order closed with four mugs cancelled](34-cancelled-purchase-remainder.png)

### 35. Review a delivery after counting

Main counted six mugs. The dock reported four more on the same date. The reviewer checks the packing slip and count sheet before approving the four outstanding units.

![Purchase order showing the pending arrival and approval fields](35-post-count-review.png)

### 36. Partial sales shipment

Main started with seven mugs. Confirming SO-1001 reserved five. After shipping three, two remain reserved and outstanding. The shipment opens the posted issue for that order line.

![Sales order after a partial shipment](36-partial-sales-shipment.png)

### 37. Inspect a customer return

Open the original shipment’s issue and authorize one returned mug. Receiving it into Returns Hold increases physical stock by one. Release it after inspection to make it available for another sale.

![One customer return awaiting inspection in Returns Hold](37-returns-hold.png)

### 38. Release or write off a customer return

Two mugs came back from the same shipment. Inspection released the first for sale. Staff recorded a chipped rim on the second, and the reviewer wrote it off from hold. The issue retains both outcomes.

![Customer return history showing release and write-off](38-customer-return-dispositions.png)

### 39. Dispatch a supplier return

The supplier accepted one mug back from delivery RB-208. Posting dispatch reduced Main’s balance from ten mugs to nine. Five notebooks remain in stock.

![Supplier return recorded against its original purchase receipt](39-supplier-return.png)

## Finance

These walkthroughs use isolated India/INR organisations. All displayed invoice numbers are verification numbers.

### 40. Configure invoicing

Mira configures the seller, Karnataka state code, GST fixture mode, MUG series, cutover, price basis and paise rounding. Live use requires the business's confirmed settings.

![India invoicing setup](40-invoicing-setup.png)

### 41. Issue and dispatch three mugs

SO-1001 reserved five mugs. The invoice bills three at ₹175. The immutable print view shows ₹525 before collection. The linked shipment posts the three-unit issue.

![Issued dispatch invoice](41-dispatch-invoice.png)

### 42. Reconcile billing

After cancelling two units, Riverbend Books pays ₹200 the following day. Both the customer balance and the invoice show ₹325 outstanding.

![Customer balance after collection](42-billing-balances.png)

Open the invoice to see its original ₹525 total, the ₹325 outstanding balance and the linked receipt RCPT-200.

![Invoice total and outstanding balance after the partial receipt](42a-invoice-after-payment.png)

### 43. Move cash to bank

Before posting, the draft shows CASH-TO-BANK, the effective date and INR 200 from Cash to Bank.

![Transfer draft showing the amount and direction](43a-transfer-review.png)

CASH-TO-BANK moves ₹200 between the two accounts. Open the posted transfer to inspect both signed entries.

![Both cash transfer entries](43-cash-transfer.png)

### 44. Review operational cash flow

The receipt contributes ₹200 of external inflow on 11 April. The two transfer entries on 12 April leave closing cash at ₹200. Each reference opens its transaction.

![Payment-date cash flow with transfer drill-down](44-cash-flow.png)

### 45. Trace supplier cost evidence

RB-201 delivered ten mugs at ₹100. Two bills matched six and four units at ₹105. The ₹10 supplier allowance brings net matched cost to ₹1,040 and the difference to ₹40. Payment clears the supplier balance.

![Receipt matching after supplier credit and payment](45-supplier-cost-evidence.png)

### 46. Inspect a mixed-rate invoice after a dispatch retry

The mug and sample label have illustrative rates of 5% and 18%. Stored taxable value of ₹118.06 plus ₹5.92 tax gives ₹123.98. A count closed the original dispatch date. The issued invoice retained its number when dispatch succeeded the following day.

![Issued invoice with named GST components](46-issued-gst-invoice.png)


### 47–49. Approve and reconcile a staffed payment

In a fresh verification organisation the Owner assigned a Bookkeeper, enabled a ₹200 transfer threshold, approved the Bookkeeper’s deposit, posted it and matched its two evidence references.

![Assigned Bookkeeper permissions](47-bookkeeper-access.png)

![Independent approval of the cash deposit](48-transfer-approval.png)

![Posted deposit with bank statement and cash slip](49-transfer-reconciliation.png)


### 50. Preview a customer receipt

Enter receipt reference **RCPT-200**, payment date **11 April 2020**, account **Cash**, and allocate **₹200** to the **₹525** invoice. Saving preserves the posted balance. Posting leaves **₹325** outstanding. Open the invoice to see the applied amount under Related documents and select Download PDF for the issued ₹525 copy.

![Customer receipt showing the remaining balance before posting](50-receipt-preview.png)

### 51. Review member access

The selected section and workspace are highlighted. The Owner appears with a fixed role label. Expand **Effective access preview** to inspect permissions. Staff with editable roles have a selector and an assignment action.

[Desktop member list](51-owner-access.png) · [Mobile access preview](51a-owner-access-mobile.png)

## M5 valuation and margin

These examples use isolated INR organisations. Use **Valuation & margin** in the sidebar for the company-wide cost comparison. **Report through** selects the business date. **Evidence through** selects which postings were known when the report was prepared.

### 52. Compare FIFO and moving average

Ten mugs arrived at ₹100 and ten at ₹120. After ten sold, FIFO shows ₹1,200 ending inventory and ₹1,000 COGS. Moving average shows ₹1,100 for both.

![Cost comparison at the original evidence cutoff](52-two-purchase-prices.png)

Including the later ₹20 freight bill assigns ₹20 to FIFO COGS. Moving average assigns ₹10 each to remaining inventory and COGS. The separate transfer fixture shows the movement history after three units moved to Outlet and the transfer was reversed. The company totals reconcile to the same values.

![Cost comparison including the late freight bill](52a-late-freight.png)
![FIFO source transactions for the transfer and reversal](52b-transfer-cost.png)

### 53–54. Preview and sign a November close

In this fixture, ten units arrived at ₹100 and four shipped. The November preview shows ₹600 inventory and ₹400 COGS under each method. Finance can inspect the provisional cost notice before closing the period. The signed view records the cutoff.

![November valuation before close](53-provisional-valuation.png)
![Valuation by SKU expanded at mobile width](53a-valuation-mobile.png)
![November valuation signed through month end](54-signed-close.png)

### 55–57. Trace a December cost adjustment

The supplier billed ₹1,040 for the ten units. Open **Trace 40** to see ₹24 allocated to the six remaining units and ₹16 to the four sold. The receipt and bill links open the documents used for the calculation.

![December adjustment and allocation trace](55-forwarded-cost-trace.png)
![Receipt opened from the valuation trace](56-valuation-receipt.png)
![Supplier bill opened from the valuation trace](57-valuation-bill.png)

### 58. Review missing cost and returned stock

Adding an item quantity without a documented cost produces a warning and disables close. In the separate returns example, inspection released one returned unit and disposed of another. The latter records a ₹125 inventory loss.

![Valuation preview with missing cost and disabled close](58-blocked-close.png)
![FIFO source transactions for the returned and written-off stock](58a-return-writeoff.png)

## M6 dashboards and analysis

Open **Reports** in the sidebar. The populated demo supplies the order examples. Separate verification organisations supply the CUP low-stock example, the payment and transfer example, and the signed-period comparison.

### 59–61. Check availability and minimums

Stock position lists four SKUs at each of two warehouses. In the CUP fixture, set the minimum at Main to three. Ten on hand less two held and six reserved leaves two available, one below minimum.

![Operations overview and eight stock positions](59-stock-position.png)
![Editing the Main warehouse minimum for CUP](60-edit-minimum.png)
![Below-minimum source row with available quantity and shortfall](61-below-minimum.png)
![Below-minimum report at 390 pixels wide](61a-low-stock-mobile.png)

### 62–63. Review demand and incoming purchases

Sales fulfilment shows the confirmed sales lines. Needs stock narrows the list to the backorder for eight bottles at Main. Incoming stock includes four purchase lines in this demo, two closed mug lines and two confirmed restock lines.

![Sales fulfilment by order line](62-sales-fulfilment.png)
![Backorder requiring stock](62a-needs-stock.png)
![Purchase lines and restock references](63-incoming-stock.png)

### 64. Explain the first-dispatch percentage

One of two eligible orders shipped complete. Expand **Evidence** to compare each line’s outstanding and dispatched quantities. Main shipped ten of eleven mugs. Demo Outlet shipped both bottles and its one flask. Selecting **Complete 1** isolates that order.

![Complete and split first dispatches with line evidence expanded](64-first-dispatch.png)
![Complete cohort with one source order](64a-complete-cohort.png)

### 65–67. Inspect movement history and follow a source

Select CUP in Stock movement, then select 4 April to see the contributing movement. The next images show a deliberately interrupted request, the empty result after retry, and the sales order reached using **Sale** from the complete first-dispatch row.

![Daily CUP movement and selected date](65-movement-drilldown.png)
![Temporary report failure with retry control](66-report-retry.png)
![Successful retry with no matching movement](66a-report-empty.png)
![Closed demo sales order and its two shipment lines](67-sale-source.png)

### 68–71. Reconcile Finance reports

A ₹200 collection against a ₹525 invoice leaves ₹325 receivable. Selecting the following day's transfer point shows its two entries and zero external flow. Cash reconciliation shows the transactions awaiting a match. In the December valuation fixture, both methods show ₹624 ending inventory and ₹16 period COGS, including the forwarded cost adjustment.

![Receivables through the collection date](68-outstanding-balances.png)
![Zero-flow transfer point with both cash entries](69-cash-transfer-drilldown.png)
![Cash transactions awaiting reconciliation](70-cash-reconciliation.png)
![December valuation and margin by method](71-period-margin.png)

## M7 commerce intake

The independent WooCommerce storefront and merchant both saw two mugs at ₹175 each. The PQERP operator reviewed an earlier order, recorded its disposition, corrected a SKU mapping and followed the replay to the native Sales draft. The Shopify recovery screen uses a simulated Admin API. [Case-by-case evidence](../docs/m7-acceptance.md)

![WooCommerce customer order detail](72-woo-account.png)
![WooCommerce admin line and total](73-woo-admin.png)
![Earlier order and reconciliation disposition](74-earlier-review.png)
![Mapping replay and linked draft](75-intake-replay.png)
![Simulated Shopify checkpoint and delayed delivery](76-shopify-recovery.png)

### Retrying the Sales order list

When an order-list request fails, choose **Retry sales orders** in the affected panel. The Customers list remains available. [Verification](../docs/m7-acceptance.md#sales-workspace-repair--29-november-2026)

![Sales orders panel with its retry action](77-sales-retry.png)

### Connecting WooCommerce directly

Create a WooCommerce connection in PQERP and copy its URL and one-time signing credential. In WooCommerce open **Settings → Advanced → Webhooks → Add webhook**. Enter those values in **Delivery URL** and **Secret**. The screenshots use a disposable connection with its credential hidden and the shop’s unsaved form. [Intake and recovery](../docs/m7-acceptance.md#operator-procedure)

![PQERP WooCommerce connection setup](78-woo-direct-setup.png)
![WooCommerce Add webhook form](79-woo-add-webhook.png)

For the read-only comparison workflow, expand **Compare WooCommerce orders** on the existing WooCommerce connection. The Operations and Finance reports provide the demand, payment and stock views. [Setup and interpretation](../docs/m7-commerce-order-intake.md#using-woocommerce-comparisons)

![Commerce payment report showing 450 INR ordered and zero collected for a paid store order](80-commerce-payments.png)

For the updated WooCommerce read-access form, open Connection settings in Sales intake. A configured connection shows its store URL and stock coverage. Choose Replace credentials to open the key fields. Omit credentials from captures. [Setup guide](../docs/m7-commerce-order-intake.md#using-woocommerce-comparisons)

## M8 Fieldstone rehearsal · 30 November 2026

Five views from the synthetic Fieldstone organisation show the cutover, Finance drill-down and recovery procedure. The display name “Stock worker” belongs to the fixture account with the Operations lead role. [Tested revision, balances and recovery measurements](../docs/m8-acceptance.md)

- [Earlier order 999 and Operations’ disposition](m8-fieldstone/earlier-order.png)
- [Order 1000, shipped line, linked issue and test invoice](m8-fieldstone/linked-sale.png)
- [Paid test invoice opened from the Finance commerce report](m8-fieldstone/report-invoice.png)
- [Page-two connector alert visible to Operations](m8-fieldstone/connector-alert.png)
- [Order 2000 recovered from the source list and delivered late](m8-fieldstone/recovery.png)

## M11 Replenishment

These screens use an isolated Northstar fixture with four SKUs, including a blue mug. The separate two-warehouse review fixture has different balances. See [M11 decisions and checks](../docs/m11-replenishment-and-procurement-planning.md#verification-and-release-record).

[Search by code or product name](86-sku-picker.png). Typing only changes suggestions. Select a result to apply it. **Showing** identifies the current selection across Overview, Planning and Policies. Matching codes and names appear once. Choose **All SKUs** to clear the highlighted selection.

1. [Enable a policy](84-policies.png). All pairs start disabled. Choose Reorder to target, enter 20 and 50, then save. The screenshot shows the form before saving.
2. [Overview](81-replenishment.png) counts each SKU separately at each warehouse. This example has one buying requirement at Main. Select a count or warehouse bar to inspect its rows. Expand [How counts work](81a-count-guide.png) for the counting rules.
3. [Planning at 390 pixels](82-planning-mobile.png) and [320 pixels](82a-planning-narrow.png) show the current quantities. Expand a row with its arrow. Disabled policies omit the required quantity. With no supply or demand the requirement is 50.
4. [Procurement](83-procurement.png) and [mobile review](83a-procurement-mobile.png) show 50 units at INR 125 each. Enter a reference and create the native draft.
5. [History](85-planning-history.png) preserves the selection and opens the resulting purchase. Confirmation remains a separate Purchasing action.

6. [Awaiting delivery](87-awaiting-delivery.png) counts one SKU at Main after 20 of 50 units arrive. No further purchase is needed. [Open the count](88-awaiting-mobile.png) to see the remaining 30 units. Receiving them clears the count.

Refresh these images from an isolated running app with `PQERP_WALKTHROUGH=1 PQERP_TEST_URL=http://localhost:31791 npx playwright test tests/replenishment.spec.ts tests/receipt.spec.ts`, substituting the actual verification URL.
