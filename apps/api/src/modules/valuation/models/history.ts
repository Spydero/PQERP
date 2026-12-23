import type { Context } from "../../../domain";
import { dec } from "../../finance/models/tax";
import { type Event, type Notice } from "./cost";

const day = (d: Date) => d.toISOString().slice(0, 10);
export async function history(
  { tx, orgId }: Context,
  through: string,
  cutoff: Date,
) {
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const date = { lte: new Date(through) },
    at = { lte: cutoff };
  const moves = await tx.movement.findMany({
    where: {
      OR: [
        { receipt: { orgId, received: date, postedAt: at } },
        { issue: { orgId, issued: date, postedAt: at } },
        { entry: { orgId, effective: date, at } },
        { transfer: { orgId, transferred: date, postedAt: at } },
      ],
    },
    orderBy: { id: "asc" },
    include: {
      receipt: { include: { sku: true } },
      issue: { include: { sku: true, shipment: true } },
      entry: { include: { sku: true, goodsReturn: true } },
      original: true,
      transfer: { include: { sku: true } },
    },
  });
  const docs = await tx.financeDocument.findMany({
    where: {
      orgId,
      postedAt: at,
      kind: { in: ["Bill", "Credit", "Invoice", "External invoice"] },
    },
    include: { lines: { orderBy: { id: "asc" } } },
    orderBy: [{ postedAt: "asc" }, { id: "asc" }],
  });
  const ledger = new Map(
    (
      await tx.valuationAdjustment.findMany({ where: { orgId, postedAt: at } })
    ).map((a) => [a.portionId, a]),
  );
  const notices: Notice[] = [];
  const warn = (sourceId: string, message: string, blocking = true) =>
    notices.push({ sourceId, message, blocking });
  const events: Event[] = [];
  const adjustments = [];
  const receipts = new Map<string, Event>();
  const matched = new Map<string, number>();
  const billParts = new Map(
    docs
      .filter((d) => d.kind === "Bill")
      .flatMap((d) => d.lines.map((l) => [l.id, l.sourceId] as const)),
  );
  const invoices = new Map(
    docs.filter((d) => d.shipmentId).map((d) => [d.shipmentId!, d]),
  );
  const dispatched = new Map<string, Event>();
  for (const m of moves) {
    const r = m.receipt,
      i = m.issue,
      t = m.transfer,
      s = m.entry;
    const source = (r ?? i ?? t ?? s)!;
    const effective = (r?.received ??
      i?.issued ??
      t?.transferred ??
      s?.effective)!;
    const posted = (r?.postedAt ?? i?.postedAt ?? t?.postedAt ?? s?.at)!;
    const origin = m.originalId ?? s?.goodsReturn?.sourceId ?? undefined;
    const kind = r
      ? "Receipt"
      : t
        ? "Transfer"
        : i
          ? i.reason === "CUSTOMER_SHIPMENT"
            ? "Shipment"
            : i.reason
          : m.original?.transferId
            ? "Transfer reversal"
            : m.original?.receiptId
              ? "Receipt reversal"
              : s?.kind === "HOLD_DISPOSAL"
                ? "Hold disposal"
                : s?.kind === "SUPPLIER_RETURN"
                  ? "Supplier return"
                  : s!.kind;
    const e: Event = {
      id: m.id,
      sourceId: source.id,
      link: r ? "Receipt" : i ? "Issue" : t ? "Transfer" : "Entry",
      date: day(effective),
      at: posted.toISOString(),
      kind,
      origin,
      order: m.postingOrder?.toString(),
      holdDelta: s?.holdDelta,
      returnId: s?.returnId ?? undefined,
      warehouse:
        r?.warehouseId ??
        i?.warehouseId ??
        m.warehouseId ??
        (m.quantity < 0 ? t!.sourceId : t!.destinationId),
      sku: source.sku.code,
      skuId: source.skuId,
      unit: source.unit,
      reference: r?.reference || s?.reason || source.id,
      quantity: m.quantity,
      unitCost: (r?.cost ?? s?.unitCost)?.toString(),
    };
    if (
      (r?.currency ?? s?.currency ?? org.currency) !== org.currency ||
      source.unit !== source.sku.unit
    ) {
      warn(
        source.id,
        "Confirm currency and base-unit conversion before valuation.",
      );
      e.unitCost = undefined;
    }
    if (r) receipts.set(r.id, e);
    if (i && kind === "Shipment") {
      const invoice = i.shipment && invoices.get(i.shipment.shipmentId);
      const portion = invoice?.lines.find(
        (l) => l.sourceId === i.shipment?.lineId,
      );
      const taxable = (portion?.evidence as { taxable?: string } | undefined)
        ?.taxable;
      if (taxable === undefined)
        warn(
          source.id,
          "Match dispatch to documented tax-exclusive revenue.",
          false,
        );
      else {
        e.sales = taxable;
        e.invoiceId = invoice!.id;
        dispatched.set(portion!.id, e);
        e.reference = invoice!.number ?? invoice!.reference;
      }
    }
    events.push(e);
  }
  const releases = await tx.stockEntry.findMany({
    where: { orgId, kind: "HOLD_RELEASE", effective: date, at },
    include: { sku: true },
  });
  for (const r of releases)
    events.push({
      id: r.id,
      sourceId: r.id,
      link: "Entry",
      date: day(r.effective),
      at: r.at.toISOString(),
      reference: r.reason,
      origin: r.returnId
        ? events.find(
            (e) => e.returnId === r.returnId && e.kind === "CUSTOMER_RETURN",
          )?.id
        : undefined,
      sku: r.sku.code,
      skuId: r.skuId,
      unit: r.unit,
      warehouse: r.warehouseId,
      kind: r.kind,
      quantity: 0,
      holdDelta: r.holdDelta,
      returnId: r.returnId ?? undefined,
    });
  for (const e of events.filter((e) => e.kind === "Hold disposal"))
    e.origin = events.find(
      (r) => r.returnId === e.returnId && r.kind === "CUSTOMER_RETURN",
    )?.id;
  for (const d of docs) {
    const snapshot = d.snapshot as Record<string, string | null>;
    if (d.kind === "Bill" && d.lines.some((l) => receipts.has(l.sourceId))) {
      for (const field of ["unmatched", "freightResidual"]) {
        if (!dec(snapshot[field] ?? 0).isZero())
          warn(
            d.id,
            "Allocate " +
              field +
              " of " +
              snapshot[field] +
              " on " +
              d.reference,
          );
      }
    }
    for (const l of d.lines) {
      const ev = l.evidence as {
        knownCost?: string;
        costCredit?: string | null;
        category?: string;
        components?: { amount: string; recoverability?: string }[];
      };

      const receiptId =
        d.kind === "Bill" ? l.sourceId : billParts.get(l.sourceId);
      const receipt = receiptId && receipts.get(receiptId);
      if (
        d.kind === "Credit" &&
        dispatched.has(l.sourceId) &&
        day(d.effective) <= through
      ) {
        const shipment = dispatched.get(l.sourceId)!;
        events.push({
          ...shipment,
          id: l.id,
          sourceId: d.id,
          reference: d.reference,
          link: "Finance",
          kind: "Sales credit",
          origin: shipment.id,
          date:
            day(d.effective) > shipment.date ? day(d.effective) : shipment.date,
          at: d.postedAt!.toISOString(),
          order: undefined,
          quantity: 0,
          sales: dec(snapshot.taxable ?? 0)
            .neg()
            .toFixed(2),
        });
      }
      if (!receipt || !["Bill", "Credit"].includes(d.kind)) continue;
      const adjustment = ledger.get(l.id);
      if (!adjustment || adjustment.difference === null)
        warn(d.id, "Resolve missing cost allocation on portion " + l.id + ".");
      const delta = dec(adjustment?.difference ?? 0);
      if (d.kind === "Bill") {
        matched.set(
          receipt.sourceId,
          (matched.get(receipt.sourceId) ?? 0) + l.quantity,
        );
        if (
          ev.knownCost === undefined ||
          ev.components?.some(
            (c) => c.recoverability === "Unresolved" && dec(c.amount).gt(0),
          )
        )
          warn(
            d.id,
            "Resolve supplier cost and tax recovery for " + receipt.reference,
          );
      } else if (ev.costCredit == null) {
        warn(
          d.id,
          "Identify the cost component of supplier credit " + d.reference,
        );
      } else if (ev.category === "Goods return") {
        const returned = events.find(
          (e) => e.returnId === d.returnId && e.kind === "Supplier return",
        );
        if (returned && day(d.effective) <= through)
          events.push({
            ...returned,
            id: l.id,
            sourceId: d.id,
            reference: d.reference,
            link: "Finance",
            kind: "Supplier return credit",
            origin: returned.id,
            date: day(d.effective),
            at: d.postedAt!.toISOString(),
            order: undefined,
            quantity: 0,
            creditedUnits: l.quantity,
            creditedCost: ev.costCredit,
          });
        else if (day(d.effective) <= through)
          warn(
            d.id,
            "Match supplier goods credit to its posted physical return.",
          );
      }
      if (receipt.unitCost !== undefined)
        receipt.difference = dec(receipt.difference ?? 0)
          .plus(delta)
          .toString();
      adjustments.push({
        portion: l.id,
        sourceId: d.id,
        reference: d.reference,
        receiptId: receipt.sourceId,
        movementId: receipt.id,
        quantity: l.quantity,
        delta: delta.toString(),
        date: day(d.effective),
        at: d.postedAt!.toISOString(),
        evidence: l.evidence,
      });
    }
  }
  for (const [id, r] of receipts) {
    const remaining = r.quantity - (matched.get(id) ?? 0);
    if (remaining > 0)
      warn(
        id,
        remaining +
          " " +
          r.unit +
          " at documented provisional cost " +
          r.unitCost +
          " (" +
          r.reference +
          ")",
        false,
      );
  }
  // Timestamps order legacy rows. New stock postings have a recorded sequence even when
  // transactions overlap. Keep zero-quantity Finance/inspection records in their time slots.
  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.at.localeCompare(b.at) ||
      a.id.localeCompare(b.id),
  );
  const slots = new Map<string, number[]>();
  const legacy = new Map<string, Event[]>();
  for (const [index, e] of events.entries()) {
    if (e.order) {
      const group = slots.get(e.date) ?? [];
      group.push(index);
      slots.set(e.date, group);
    } else if (e.quantity && !e.kind.startsWith("Transfer")) {
      const key = JSON.stringify([e.date, e.at, e.sku]);
      const peers = legacy.get(key) ?? [];
      if (
        peers.some(
          (p) =>
            p.origin !== e.id && e.origin !== p.id && p.sourceId !== e.sourceId,
        )
      )
        warn(
          e.sourceId,
          "Confirm the sequence of legacy postings at " +
            e.at +
            " for " +
            e.sku +
            ".",
        );
      peers.push(e);
      legacy.set(key, peers);
    }
  }
  for (const group of slots.values()) {
    const ordered = group
      .map((i) => events[i])
      .sort((a, b) => dec(a.order!).cmp(b.order!));
    group.forEach((index, k) => {
      events[index] = ordered[k];
    });
  }
  const byId = new Map(events.map((e) => [e.id, e]));
  const ordered: Event[] = [];
  const seen = new Set<string>();
  function append(e: Event) {
    if (seen.has(e.id)) return;
    seen.add(e.id);
    const parent = e.origin && byId.get(e.origin);
    if (parent && parent.date === e.date) append(parent);
    ordered.push(e);
  }
  events.forEach(append);
  return { currency: org.currency, events: ordered, adjustments, notices };
}
