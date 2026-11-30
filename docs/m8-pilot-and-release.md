# M8 · Pilot and release

**Status · 30 November 2026.** The isolated Fieldstone WooCommerce rehearsal at Main is complete and met its acceptance targets. The production release is on hold. The rehearsal used the merged [M7 implementation](m7-acceptance.md). The original plan named Shopify first. Its installed development-store check remains open. The owner will choose the live merchant and platform separately. [Rehearsal evidence, measured results and outstanding release decisions](m8-acceptance.md)

## Pilot decisions before rehearsal

Before rehearsal, the pilot owner and operations lead record the expected peak order volume, acceptable response time, maximum data loss and maximum recovery time. Assign a support contact, a rollback decision owner and a cutover point for order import and native invoice numbering.

The merchant identifies the store, warehouse mappings, opening-data owner and person authorised to release or pause operations. Finance confirms the existing accounting system, invoice series and applicable registration workflow. Base volume and recovery targets on the merchant's busiest trading period and the downtime and re-entry work they can tolerate. Record their agreed values before measuring results.

## Approved transition for existing orders

Agree the cutover instant with the merchant and record both local time with offset and UTC. Snapshot open orders and outstanding lines, including amounts already shipped, invoiced or paid. Staff reconcile each earlier order individually against existing PQERP and accounting records, link the source references, and sign off any remaining commitment and who will fulfil it. Use a partly shipped and partly billed order in rehearsal. Verify that its existing quantities and invoice survive replay and that a new order created exactly at cutover appears once.

## Rehearsal procedure for the live pilot

1. Rehearse migration with populated data and restricted runtime grants. Reconcile opening SKU quantities by warehouse, open orders and reservations, valuation and cash by account against signed pilot inputs.
2. Run a pilot order from the selected store’s intake through confirmation, dispatch, invoicing and receipt of payment. Trace M6 report figures to source records, check denied access, and reconcile closing stock and cash with the operator and accountant. For applicable GST registration, attach provider acceptance and Finance sign-off before live issuance.
3. Run the agreed peak workload. Trigger a connector failure, verify monitoring reaches the assigned operator, and recover a missed order. Restore a populated backup in isolation, record actual recovery time and data loss, replay the overlap from the selected store’s read-only source list and compare records, audit history and report totals to the agreed recovery point.
4. Rehearse pausing intake while preserving accepted events. Reconcile orders received during the pause and resume from the recorded checkpoint. Account for every invoice already issued and stock movement already posted before authorising resumption.
5. Record expected and actual results, reconciliation differences, support handover and the owner's release or hold decision. An unmet recovery target or unexplained stock or cash difference keeps the affected pilot workflow on hold.

Use the release rehearsal to demonstrate business acceptance, data migration, operational support and a named go-live decision. [Dynamics 365 go-live checklist](https://learn.microsoft.com/en-us/dynamics365/guidance/implementation-guide/prepare-go-live-checklist)

## Evidence and release record

Record the tested revision, full regression results, pilot sign-offs, recovery targets and measured results, reconciled totals, open exceptions and the release or hold decision in the [change notes](change-notes.md). Capture redacted screenshots of intake, the earlier-order reconciliation, source drill-downs and recovery results. Keep credentials and identifiable customer data out of shared records.
