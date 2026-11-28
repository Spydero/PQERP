# PQERP screenshot walkthrough

A single Northstar Stationery demonstration follows two SKUs from account creation through stock posting, reconciliation and staff offboarding. The records were entered through the local web interface in an isolated verification database. Dates on stock documents are business dates.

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

![Save the receipt draft](07-receipt-draft.png)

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
