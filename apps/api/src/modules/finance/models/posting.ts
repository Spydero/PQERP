import { AfterCommit, type Context, Problem } from "../../../domain";
import { registrationPayload, cancelledRegistration } from "./registration";
import { businessDate } from "../../inventory/models/stock";
import { lockOrder as lockPurchase } from "../../purchasing/models/orders";
import { ship, shipment } from "../../sales/models/orders";
import { date, document, type Input } from "./input";
import {
  audit,
  conflict,
  detail,
  fingerprint,
  json,
  lock,
  one,
  outstanding,
  unique,
} from "./ledger";
import { enforceApproval } from "./controls";
import { calculateInvoice } from "./invoices";
import { dec, sum } from "./tax";

export async function prepare(ctx: Context, input: Input, editId?: string, expectedFingerprint?:string) {
  const { tx, orgId } = ctx;
  await lock(ctx);

  const prior = await tx.financeDocument.findUnique({
    where: { orgId_requestId: { orgId, requestId: input.requestId } },
    include: detail,
  });
  if (ctx.role === "Operator" && input.kind === "Invoice") {
    const previous = prior ? document.parse(prior.input) : null;
    if (
      input.basis ||
      input.lines.some((l) => l.override) ||
      (previous?.kind === "Invoice" &&
        (previous.basis || previous.lines.some((l) => l.override)))
    )
      throw new Problem(
        403,
        "Finance confirms legacy price basis and tax corrections.",
      );
  }
  if (!editId && prior) {
    if (!sameSnapshot(prior.input, input))
      conflict("Request already used for different details.");
    return prior;
  }
  if (
    editId &&
    (!prior ||
      prior.id !== editId ||
      prior.postedAt ||
      prior.kind !== input.kind)
  )
    conflict("Only the original draft can be edited.");
  if ("sourceId" in input) await one(ctx, input.sourceId);
  if ("returnId" in input && input.returnId)
    await tx.goodsReturn.findFirstOrThrow({
      where: { orgId, id: input.returnId },
    });
  if ("orderId" in input)
    await tx.salesOrder.findFirstOrThrow({
      where: { orgId, id: input.orderId },
    });
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });

  const review =
    input.kind === "Invoice" ? await calculateInvoice(ctx, input) : null;
  const data = {
    orgId,
    requestId: input.requestId,
    kind: input.kind,
    effective: date(input.effective),
    reference: input.reference,
    fingerprint: fingerprint(canonical(editId && input.kind !== "Invoice" ? [prior?.fingerprint, input, review] : [input, review])),
    currency: org.currency,
    input: json(input),
    orderId: "orderId" in input ? input.orderId : null,
    sourceId: "sourceId" in input ? input.sourceId : null,
    returnId: "returnId" in input ? input.returnId : null,
    partyId: review?.partyId ?? null,
    partyName: review?.partyName ?? null,
    amount: review?.amount ?? "0",
    snapshot: json(
      review ? { ...review.snapshot, problems: review.problems } : {},
    ),
  };
  if (editId && expectedFingerprint && prior?.fingerprint !== expectedFingerprint) conflict("Draft changed. Reopen it before editing.");
  if (editId && prior?.review) await tx.financeReview.delete({where:{documentId:editId}});
  const result = editId
    ? await tx.financeDocument.update({
        where: { id: editId },
        data,
        include: detail,
      })
    : await tx.financeDocument.create({ data, include: detail });
  await audit(
    ctx,
    result.id,
    editId ? "draft.revised" : "draft.created",
    input,
  );
  return result;
}
export async function post(ctx: Context, id: string, reviewed: string) {
  const { tx, orgId } = ctx;
  await lock(ctx);
  const doc = await one(ctx, id);
  if (ctx.customRights && doc.kind !== "Customer receipt") throw new Problem(403,"This role may only post customer receipts.");
  if (doc.fingerprint !== reviewed)
    conflict("Draft changed. Reload before posting.");
  if (doc.postedAt) return doc;
  const input = document.parse(doc.input);
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  if (input.effective > businessDate(new Date(), org.timezone))
    conflict("Posting date is in the future.");
  await enforceApproval(ctx,doc);
  let irpPayload;
  let amount = dec(0),
    snapshot: unknown = input,
    number: string | undefined,
    partyId: string | undefined,
    partyName: string | undefined;
  const portion = async (
    sourceId: string,
    quantity: number,
    value: string,
    evidence: unknown,
  ) =>
    tx.financePortion.create({
      data: {
        orgId,
        documentId: id,
        sourceId,
        quantity,
        amount: value,
        evidence: json(evidence),
      },
    });
  const entry = async (account: string, value: string) =>
    tx.cashEntry.create({
      data: { orgId, documentId: id, account, amount: value },
    });
  const source = async (sourceId: string, kinds: string[]) => {
    const parent = await one(ctx, sourceId);
    if (
      !parent.postedAt ||
      !kinds.includes(parent.kind) ||
      parent.effective > doc.effective
    )
      conflict("Select a posted source effective on or before this date.");
    return parent;
  };
  if (input.kind === "Invoice") {
    const calc = await calculateInvoice(ctx, input);
    if (calc.problems.length) conflict(calc.problems.join(" "));
    // Compare canonical content because PostgreSQL jsonb reorders object keys.
    if (!sameSnapshot(doc.snapshot, { ...calc.snapshot, problems: [] }))
      conflict(
        "Tax or order details changed. Refresh the draft and review it again.",
      );
    if (
      await tx.financeDocument.count({
        where: {
          orgId,
          orderId: input.orderId,
          reference: input.reference,
          kind: "Invoice",
          postedAt: { not: null },
        },
      })
    )
      conflict("This dispatch reference already has an issued invoice.");
    const profile = await tx.financeProfile.update({
      where: { orgId },
      data: { nextNumber: { increment: 1 } },
    });
    const live = calc.snapshot.environment === "Live";
    if (live && input.effective !== businessDate(new Date(), org.timezone))
      conflict(
        "Use the organisation’s current issuance date for a live invoice.",
      );
    number =
      (live ? "" : "TEST-") +
      profile.series +
      "-" +
      String(profile.nextNumber - 1).padStart(6, "0");
    if (calc.snapshot.irp === "Required" && number.length > 16)
      conflict(
        "The registration number exceeds 16 characters. Review the series.",
      );
    irpPayload = registrationPayload(calc.snapshot, number);
    amount = dec(calc.amount);
    snapshot = calc.snapshot;
    partyId = calc.partyId;
    partyName = calc.partyName;
    await tx.salesOrder.updateMany({
      where: { orgId, id: input.orderId, priceBasis: null },
      data: { priceBasis: calc.snapshot.basis },
    });
    for (const line of calc.lines)
      await portion(line.sourceId, line.quantity, line.amount, line);
  } else if (input.kind === "External invoice") {
    const order = await tx.salesOrder.findFirstOrThrow({
      where: { orgId, id: input.orderId },
      include: { customer: true },
    });
    if (order.billingRequired)
      conflict("New pilot sales require native invoicing.");
    const shipment = await tx.shipment.findFirstOrThrow({
      where: { orgId, orderId: order.id, id: input.shipmentId },
    });
    if (
      await tx.financeDocument.count({
        where: { orgId, shipmentId: shipment.id },
      })
    )
      conflict("This shipment already has an invoice.");
    await tx.financeDocument.update({
      where: { id },
      data: { shipmentId: shipment.id },
    });
    partyId = order.customerId;
    partyName = order.customer.name;
    amount = dec(input.amount);
    snapshot = {
      issuer: input.issuer,
      externalNumber: input.reference,
      shipment: shipment.reference,
      order: order.reference,
      historicalSettlement: "Unknown",
    };
  } else if (input.kind === "Bill") {
    unique(input.lines.map((l) => l.receiptId));
    const supplier = await tx.supplier.findFirstOrThrow({
      where: { orgId, id: input.supplierId },
    });
    partyId = supplier.id;
    partyName = supplier.name;
    const allocatedFreight = sum(input.lines.map((l) => l.freight));
    if (
      input.sharedFreight &&
      (!input.allocationBasis || allocatedFreight.gt(input.sharedFreight))
    )
      conflict(
        "Record the shared freight basis and keep allocations within its source amount.",
      );
    let matched = dec(0),
      original = dec(0),
      cost = dec(0),
      unresolvedTax = dec(0);
    for (const l of input.lines) {
      const link = await tx.purchaseReceipt.findFirstOrThrow({
        where: { orgId, receiptId: l.receiptId },
      });
      await lockPurchase(ctx, link.orderId);
      const r = await tx.receipt.findFirstOrThrow({
        where: {
          orgId,
          id: l.receiptId,
          purchase: { line: { order: { supplierId: supplier.id } } },
        },
        include: { movement: { include: { reversal: true } }, sku: true },
      });
      if (!r.postedAt || !r.movement || r.movement.reversal)
        conflict("Match a posted receipt that has not been reversed.");
      const used = await tx.financePortion.aggregate({
        where: {
          orgId,
          sourceId: r.id,
          document: { kind: "Bill", postedAt: { not: null } },
        },
        _sum: { quantity: true },
      });
      if (l.quantity > r.quantity - (used._sum.quantity ?? 0))
        conflict("Bill exceeds remaining receipt quantity.");
      const base = dec(l.unitPrice)
        .times(l.quantity)
        .minus(l.discount)
        .toDecimalPlaces(2);
      if (base.isNegative()) conflict("Discount exceeds line amount.");
      const components = l.components ?? [
        { name: l.taxName, amount: l.tax, recoverability: l.recoverability },
      ];
      if (l.components && !sum(components.map((c) => c.amount)).eq(l.tax))
        conflict("Supplier tax components must reconcile to the line tax.");
      const payable = base.plus(l.freight).plus(l.tax);
      const knownCost = base
        .plus(l.freight)
        .plus(
          sum(
            components
              .filter((c) => c.recoverability === "Non-recoverable")
              .map((c) => c.amount),
          ),
        );
      const estimated = dec(r.cost).times(l.quantity);
      original = original.plus(estimated);
      cost = cost.plus(knownCost);
      matched = matched.plus(payable);
      unresolvedTax = unresolvedTax.plus(
        sum(
          components
            .filter((c) => c.recoverability === "Unresolved")
            .map((c) => c.amount),
        ),
      );
      await portion(r.id, l.quantity, payable.toFixed(2), {
        ...l,
        components,
        sku: r.sku.code,
        orderId: link.orderId,
        deliveryId: link.deliveryId,
        movementId: r.movement.id,
        receiptEffective: r.received.toISOString().slice(0, 10),
        receiptPostedAt: r.postedAt.toISOString(),
        receiptUnitCost: r.cost.toString(),
        receiptTaxTreatment: "Unknown",
        originalCost: estimated.toString(),
        taxable: base.toFixed(2),
        knownCost: knownCost.toFixed(2),
        variance: knownCost.minus(estimated).toFixed(2),
        chargeAllocation: input.allocationBasis ?? "Direct to matched portion",
        currency: r.currency,
      });
    }
    amount = dec(input.supplierTotal);
    snapshot = {
      sharedFreight: input.sharedFreight ?? null,
      allocationBasis: input.allocationBasis ?? null,
      freightResidual: input.sharedFreight
        ? dec(input.sharedFreight).minus(allocatedFreight).toFixed(2)
        : null,
      originalCost: original.toString(),
      knownCost: cost.toFixed(2),
      variance: cost.minus(original).toFixed(2),
      unresolvedTax: unresolvedTax.toFixed(2),
      roundOff: input.roundOff,
      unmatched: amount.minus(matched).minus(input.roundOff).toFixed(2),
    };
  } else if (input.kind === "Credit") {
    const parent = await source(input.sourceId, ["Invoice", "Bill"]);
    const l = parent.lines.find((l) => l.id === input.portionId);
    if (!l) conflict("Select a portion of the credited document.");
    const used = await tx.financePortion.aggregate({
      where: {
        orgId,
        sourceId: l.id,
        document: { kind: "Credit", postedAt: { not: null } },
      },
      _sum: { quantity: true, amount: true },
    });
    amount = dec(input.amount);
    const credits = await tx.financeDocument.aggregate({
      where: {
        orgId,
        sourceId: parent.id,
        kind: "Credit",
        postedAt: { not: null },
      },
      _sum: { amount: true },
    });
    if (
      amount.plus(credits._sum.amount ?? 0).gt(parent.amount) ||
      input.quantity + (used._sum.quantity ?? 0) > l.quantity
    )
      conflict("Credit exceeds original value or quantity.");
    const rounding = dec(
      (parent.snapshot as { roundOff?: string }).roundOff ?? 0,
    );
    // Allocate once by cumulative gross shares. Even a many-line invoice rounded down to zero can be fully credited.
    const totalGross = sum(parent.lines.map((p) => p.amount));
    const priorGross = sum(
      parent.lines
        .slice(
          0,
          parent.lines.findIndex((p) => p.id === l.id),
        )
        .map((p) => p.amount),
    );
    const roundingThrough = (gross: typeof totalGross) =>
      totalGross.isZero()
        ? dec(0)
        : rounding.times(gross).div(totalGross).toDecimalPlaces(2);
    const lineRounding = roundingThrough(priorGross.plus(l.amount)).minus(
      roundingThrough(priorGross),
    );
    const lineDue = dec(l.amount).plus(lineRounding);
    if (
      (amount.isZero() &&
        (!lineDue.eq(used._sum.amount ?? 0) || !input.quantity)) ||
      amount.plus(used._sum.amount ?? 0).gt(lineDue)
    )
      conflict("Credit exceeds source line value.");
    if (input.category === "Price allowance" && input.quantity)
      conflict("A price allowance credits no units.");
    if (input.returnId) {
      const r = await tx.goodsReturn.findFirstOrThrow({
        where: { orgId, id: input.returnId, status: "POSTED" },
        include: {
          source: { include: { issue: { include: { shipment: true } } } },
        },
      });
      const relates =
        parent.kind === "Bill"
          ? r.source.receiptId === l.sourceId
          : r.source.issue?.shipment?.shipmentId === parent.shipmentId &&
            r.source.issue?.shipment?.lineId === l.sourceId;
      const returned = await tx.financePortion.aggregate({
        where: {
          orgId,
          document: { returnId: input.returnId, postedAt: { not: null } },
        },
        _sum: { quantity: true },
      });
      if (
        !relates ||
        !input.quantity ||
        input.quantity + (returned._sum.quantity ?? 0) > r.quantity
      )
        conflict("Credit does not match returned units.");
    }
    if (input.category === "Goods return" && !input.returnId)
      conflict("Select the posted goods return.");
    partyId = parent.partyId!;
    partyName = parent.partyName!;
    const evidence = l.evidence as { tax?: string };
    const costCredit =
      parent.kind === "Bill"
        ? (input.costCredit ??
          (dec(evidence.tax ?? 0).isZero() ? input.amount : null))
        : null;
    if (costCredit && dec(costCredit).gt(amount))
      conflict("Cost credit exceeds credit amount.");
    const already = dec(used._sum.amount ?? 0);
    // Differences of cumulative rounded shares preserve the original components across successive notes.
    const share = (value: string) =>
      lineDue.isZero()
        ? dec(0)
        : dec(value)
            .times(already.plus(amount))
            .div(lineDue)
            .toDecimalPlaces(2)
            .minus(dec(value).times(already).div(lineDue).toDecimalPlaces(2));
    const original = l.evidence as {
      components?: {
        name: string;
        amount: string;
        rate?: string;
        recoverability?: string;
      }[];
    };
    const components = (original.components ?? []).map((c) => ({
      ...c,
      amount: share(c.amount).toFixed(2),
    }));
    const roundOff = share(lineRounding.toString());
    snapshot = {
      ...input,
      sourceNumber: parent.number ?? parent.reference,
      sourceKind: parent.kind,
      components,
      roundOff: roundOff.toFixed(2),
      taxable: amount
        .minus(sum(components.map((c) => c.amount)))
        .minus(roundOff)
        .toFixed(2),
      costCredit,
    };
    await portion(l.id, input.quantity, input.amount, {
      components,
      roundOff: roundOff.toFixed(2),
      costCredit,
      category: input.category,
      reason: input.reason,
      sourcePortion: l.id,
      sourceKind: parent.kind,
      returnId: input.returnId ?? null,
    });
  } else if (
    input.kind === "Customer receipt" ||
    input.kind === "Supplier payment"
  ) {
    unique(input.allocations.map((a) => a.sourceId));
    for (const a of input.allocations) {
      const parent = await source(a.sourceId, [
        input.kind === "Customer receipt" ? "Invoice" : "Bill",
      ]);
      if (partyId && partyId !== parent.partyId)
        conflict("Choose documents for one counterparty.");
      partyId = parent.partyId!;
      partyName = parent.partyName!;
      if (
        dec(a.amount).lte(0) ||
        dec(a.amount).gt(await outstanding(ctx, parent.id))
      )
        conflict("Allocation exceeds the outstanding balance or is zero.");
      amount = amount.plus(a.amount);
      await portion(parent.id, 0, a.amount, {
        number: parent.number ?? parent.reference,
      });
    }
    await entry(
      input.account,
      (input.kind === "Customer receipt" ? amount : amount.neg()).toFixed(2),
    );
  } else if (input.kind === "Refund") {
    const credit = await source(input.sourceId, ["Credit"]);
    const parent = await one(ctx, credit.sourceId!);
    amount = dec(input.amount);
    const refunded = await tx.financeDocument.aggregate({
      where: {
        orgId,
        kind: "Refund",
        sourceId: credit.id,
        postedAt: { not: null },
      },
      _sum: { amount: true },
    });
    if (
      amount.lte(0) ||
      amount.plus(refunded._sum.amount ?? 0).gt(credit.amount) ||
      amount.gt((await outstanding(ctx, parent.id)).neg()) ||
      amount.gt((await outstanding(ctx, parent.id, doc.effective)).neg())
    )
      conflict("Refund exceeds the unused credit or cash owed.");
    partyId = parent.partyId!;
    partyName = parent.partyName!;
    await entry(
      input.account,
      (parent.kind === "Invoice" ? amount.neg() : amount).toFixed(2),
    );
  } else if ("amount" in input) {
    amount = dec(input.amount);
    if (amount.lte(0) && input.kind !== "Opening")
      conflict("Enter a positive amount.");
    if (
      input.kind === "Opening" &&
      (await tx.cashEntry.count({
        where: {
          orgId,
          account: input.account,
          document: {
            OR: [{ kind: "Opening" }, { effective: { lt: doc.effective } }],
          },
        },
      }))
    )
      conflict("Opening already exists or follows an account entry.");
    await entry(
      input.account,
      (input.kind === "Opening" ? amount : amount.neg()).toFixed(2),
    );
    if (input.kind === "Transfer")
      await entry(
        input.account === "Bank" ? "Cash" : "Bank",
        amount.toFixed(2),
      );
  }
  const entries = await tx.cashEntry.findMany({
    where: { orgId, documentId: id },
  });
  if (
    entries.length &&
    (await tx.cashEntry.count({
      where: {
        orgId,
        account: { in: entries.map((e) => e.account) },
        document: { kind: "Opening", effective: { gt: doc.effective } },
      },
    }))
  )
    conflict("Transaction precedes the account opening date.");
  const result = await tx.financeDocument.update({
    where: { id },
    data: {
      postedAt: new Date(),
      amount: amount.toFixed(2),
      snapshot: json(snapshot),
      registrationPayload: irpPayload ? json(irpPayload) : undefined,
      registrationState:
        irpPayload && (snapshot as { irp: string }).irp === "Required"
          ? "Awaiting submission"
          : undefined,
      partyId,
      partyName,
      number,
    },
    include: detail,
  });
  await audit(ctx, id, "posted", {
    kind: doc.kind,
    number: number ?? null,
    amount: amount.toFixed(2),
    effective: input.effective,
  });
  return result;
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
function sameSnapshot(a: unknown, b: unknown) {
  return fingerprint(canonical(a)) === fingerprint(canonical(b));
}
export async function dispatch(ctx: Context, id: string, actualDate?: string) {
  await lock(ctx);
  const doc = await one(ctx, id);
  if (doc.kind !== "Invoice" || !doc.postedAt)
    conflict("Issue the invoice before dispatch.");
  if (doc.shipmentId) {
    const sent = await ctx.tx.shipment.findFirstOrThrow({
      where: { orgId: ctx.orgId, id: doc.shipmentId },
    });
    if (actualDate && actualDate !== sent.effective.toISOString().slice(0, 10))
      conflict("Dispatch already posted on a different date.");
    return doc;
  }
  if (doc.irn && (await cancelledRegistration(ctx, id)))
    conflict("The provider cancelled this registration.");
  if (doc.resolvedAt) conflict("Dispatch was resolved by a credit.");
  if (
    (doc.snapshot as { irp?: string }).irp === "Required" &&
    doc.registrationState !==
      ((doc.snapshot as { environment: string }).environment === "Live"
        ? "Live registered"
        : "Sandbox registered")
  )
    conflict(
      "IRP registration is required before dispatch. Reconcile the registration before goods leave.",
    );
  const input = document.parse(doc.input);
  if (input.kind !== "Invoice") conflict("Invoice required.");
  const effective = actualDate ?? input.effective;
  if (effective < input.effective)
    conflict("Dispatch cannot precede invoice issuance date.");
  const sent = await ship(
    ctx,
    input.orderId,
    shipment.parse({ ...input, effective, requestId: doc.id }),
    id,
  );
  await ctx.tx.financeDocument.update({
    where: { id },
    data: { shipmentId: sent.id },
  });
  await audit(ctx, id, "dispatched", { shipmentId: sent.id });
  return one(ctx, id);
}
export async function resolveDispatch(
  ctx: Context,
  id: string,
  reason: string,
) {
  await lock(ctx);
  const doc = await one(ctx, id);
  if (doc.kind !== "Invoice" || !doc.postedAt)
    conflict("Select an issued invoice.");
  if (
    doc.registrationState === "Reconciliation required" ||
    (doc.irn && !(await cancelledRegistration(ctx, id)))
  )
    conflict("Resolve the provider registration before correcting dispatch.");
  if (doc.resolvedAt) return doc;
  const credits = await ctx.tx.financeDocument.aggregate({
    where: {
      orgId: ctx.orgId,
      sourceId: id,
      kind: "Credit",
      postedAt: { not: null },
    },
    _sum: { amount: true },
  });
  if (!doc.amount.equals(credits._sum.amount ?? 0))
    conflict("Fully credit the invoice before resolving dispatch.");
  for (const line of doc.lines) {
    const used = await ctx.tx.financePortion.aggregate({
      where: {
        orgId: ctx.orgId,
        sourceId: line.id,
        document: { kind: "Credit", postedAt: { not: null } },
      },
      _sum: { quantity: true },
    });
    if (line.quantity !== used._sum.quantity)
      conflict("Credit each billed quantity before resolving dispatch.");
  }
  await ctx.tx.financeDocument.update({
    where: { id },
    data: { resolvedAt: new Date() },
  });
  await audit(ctx, id, "dispatch.resolved", { reason });
  return one(ctx, id);
}

// Preserve the issue failure for Finance while rolling back every attempted stock change.
export async function attemptDispatch(
  ctx: Context,
  id: string,
  effective?: string,
) {
  await lock(ctx);
  const doc = await one(ctx, id);
  if (doc.kind !== "Invoice" || !doc.postedAt)
    conflict("Issue the invoice before dispatch.");
  await ctx.tx.$executeRaw`SAVEPOINT billed_dispatch`;
  try {
    return await dispatch(ctx, id, effective);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    await ctx.tx.$executeRaw`ROLLBACK TO SAVEPOINT billed_dispatch`;
    await audit(ctx, id, "dispatch.failed", {
      reason: error.message,
      effective: effective ?? doc.effective.toISOString().slice(0, 10),
    });
    return new AfterCommit(async () => {
      throw error;
    });
  }
}
