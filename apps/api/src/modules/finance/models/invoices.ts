import { type Context, Problem } from "../../../domain";
import { date, profile, type Invoice } from "./input";
import { amounts, dec, sum } from "./tax";
import { conflict, unique } from "./ledger";
import { checkIntake, lockOrder } from "../../sales/models/orders";

export async function calculateInvoice(ctx: Context, input: Invoice) {
  const { tx, orgId } = ctx;
  await lockOrder(ctx, input.orderId);
  await checkIntake(ctx,input.orderId);
  const order = await tx.salesOrder.findFirstOrThrow({
    where: { orgId, id: input.orderId },
    include: {
      customer: true,
      lines: { include: { sku: { include: { product: true } } } },
    },
  });
  unique(input.lines.map((l) => l.lineId));
  const settings = await tx.financeProfile.findUnique({ where: { orgId } });
  const basis = order.priceBasis ?? input.basis;
  const problems: string[] = [];
  if (!settings) problems.push("Complete Invoicing setup.");
  if (!basis)
    problems.push("Finance must confirm the legacy order price basis.");
  if (!order.confirmedAt) problems.push("Confirm the sales order.");
  if (settings && date(input.effective) < settings.cutover)
    problems.push("Invoice date precedes the configured cutover.");
  const live = settings?.mode === "Live GST";
  const gst = live || settings?.mode === "Verification GST";
  if (live && process.env.PQERP_LIVE_INVOICE_ORG !== orgId)
    problems.push("Live issuance is disabled for this organisation.");
  const config = settings ? profile.parse(settings.jurisdiction) : null;
  const seller = config?.registrations.find(
    (r) => r.registration === (input.registration ?? settings?.registration),
  );
  if (!seller) problems.push("Select a configured seller registration.");
  if (gst && (!input.place || input.customerTreatment !== "Domestic"))
    problems.push("Confirm place of supply and domestic customer treatment.");
  if (config && (config.irp === "Required" || live)) {
    if (
      !gst ||
      !seller?.address ||
      !/^\d{2}[A-Z0-9]{13}$/.test(seller.registration) ||
      !input.buyer
    )
      problems.push(
        "IRP registration needs GST mode, seller and buyer GSTINs and complete addresses.",
      );
    if (
      (seller && seller.state !== seller.registration.slice(0, 2)) ||
      (input.buyer && input.buyer.state !== input.buyer.gstin.slice(0, 2))
    )
      problems.push("State code must agree with GSTIN.");
    if (!live && config.series.length > 4)
      problems.push(
        "Use at most four series characters for a verification IRP number.",
      );
  }
  const lines = [];
  for (const selection of input.lines) {
    const line = order.lines.find((l) => l.id === selection.lineId);
    if (!line) throw new Problem(404, "Sales line not found.");
    const pending = await tx.financePortion.aggregate({
      where: {
        orgId,
        sourceId: line.id,
        document: {
          kind: "Invoice",
          postedAt: { not: null },
          shipmentId: null,
          resolvedAt: null,
        },
      },
      _sum: { quantity: true },
    });
    if (selection.quantity > line.reserved - (pending._sum.quantity ?? 0))
      problems.push(
        line.sku.code + ": quantity exceeds unbilled reserved units.",
      );
    const classification = line.sku.classification;
    if (
      (live || config?.irp === "Required") &&
      (!/^\d{4,8}$/.test(classification ?? "") || line.unit !== "each")
    )
      problems.push("IRP requires a numeric HSN and the supported each unit.");
    const rates: { name: string; rate: string }[] = [];
    let selectedCode;
    if (gst && seller) {
      const rules = classification
        ? await tx.taxCode.findMany({
            where: {
              orgId,
              registration: seller.registration,
              classification,
              effective: { lte: date(input.effective) },
            },
            orderBy: [{ effective: "desc" }, { code: "asc" }],
          })
        : [];
      selectedCode = selection.override
        ? rules.find((r) => r.code === selection.override)
        : rules[0];
      if (
        !selection.override &&
        rules.length > 1 &&
        rules[0].effective.getTime() === rules[1].effective.getTime()
      )
        problems.push(
          line.sku.code +
            ": multiple codes have the same effective date. Finance must select the applicable code.",
        );
      if (!selectedCode)
        problems.push(
          line.sku.code +
            ": select a valid classification and effective tax code.",
        );
      if (selection.override && !selection.reason)
        problems.push("A tax override requires a reason.");
      if (selectedCode && input.place) {
        const rate = dec(selectedCode.rate);
        if (input.place === seller.state) {
          rates.push(
            { name: "CGST", rate: rate.div(2).toString() },
            {
              name: seller.unionTerritory ? "UTGST" : "SGST",
              rate: rate.div(2).toString(),
            },
          );
        } else rates.push({ name: "IGST", rate: rate.toString() });
        if (selectedCode.cess.gt(0))
          rates.push({ name: "Cess", rate: selectedCode.cess.toString() });
      }
    }
    lines.push({
      sourceId: line.id,
      sku: line.sku.code,
      description: line.sku.product.name,
      unit: line.unit,
      classification,
      discount: "0.00",
      code: selectedCode?.code ?? null,
      taxCodeId: selectedCode?.id ?? null,
      rateEffective: selectedCode?.effective.toISOString().slice(0, 10) ?? null,
      treatment: selectedCode?.treatment ?? null,
      overrideReason: selection.reason ?? null,
      ...amounts(
        line.price.toString(),
        selection.quantity,
        basis === "Inclusive",
        rates,
      ),
    });
  }
  const subtotal = sum(lines.map((l) => l.amount));
  const due =
    settings?.rounding === "Whole rupee"
      ? subtotal.toDecimalPlaces(0)
      : subtotal;
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const componentTotals: Record<string, string> = {};
  for (const line of lines)
    for (const c of line.components)
      componentTotals[c.name] = dec(componentTotals[c.name] ?? 0)
        .plus(c.amount)
        .toFixed(2);
  return {
    problems,
    lines,
    amount: due.toFixed(2),
    partyId: order.customerId,
    partyName: order.customer.name,
    snapshot: {
      buyer: input.buyer ?? null,
      seller: org.name,
      registration: seller ?? null,
      place: input.place ?? null,
      customerTreatment: input.customerTreatment ?? null,
      basis: basis ?? null,
      order: order.reference,
      customer: order.customer.name,
      currency: order.currency,
      effective: input.effective,
      jurisdiction: "IN",
      environment: live ? "Live" : "Local verification",
      registrationStatus:
        config?.irp === "Not applicable" && live
          ? "Registration not applicable"
          : "Unregistered",
      irp: config?.irp ?? "Unconfirmed",
      series: settings?.series ?? null,
      lines,
      componentTotals,
      taxable: sum(lines.map((l) => l.taxable)).toFixed(2),
      tax: sum(lines.map((l) => l.tax)).toFixed(2),
      roundOff: due.minus(subtotal).toFixed(2),
      amountDue: due.toFixed(2),
    },
  };
}
