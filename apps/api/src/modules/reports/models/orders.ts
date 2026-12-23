import { z } from "zod";
import type { Context } from "../../../domain";
import {
  day,
  inPeriod,
  includes,
  searched,
  type Filters,
  type Row,
} from "./table";

export async function fulfilment(
  { tx, orgId }: Context,
  f: Filters,
  report: string,
) {
  const where = {
    orgId,
    confirmedAt: { not: null },
    warehouseId: f.warehouseId,
    reference: { contains: f.reference, mode: "insensitive" as const },
  };
  const rows: Row[] = [];
  const sale = report !== "incoming";
  const orders = sale
    ? await tx.salesOrder.findMany({
        where,
        include: {
          customer: true,
          warehouse: true,
          lines: {
            include: { sku: true, items: { include: { shipment: true } } },
          },
        },
        orderBy: { reference: "asc" },
      })
    : await tx.purchaseOrder.findMany({
        where,
        include: {
          supplier: true,
          warehouse: true,
          lines: {
            include: { sku: true, receipts: { include: { delivery: true } } },
          },
        },
        orderBy: { reference: "asc" },
      });
  for (const o of orders) {
    const party = "customer" in o ? o.customer.name : o.supplier.name;
    if (!includes(party, f.party)) continue;
    const posted = (l: (typeof o.lines)[number]) =>
      "shipped" in l ? l.shipped : l.received;
    const status = o.lines.every((l) => l.ordered === posted(l) + l.cancelled)
      ? "Closed"
      : o.lines.some((l) => posted(l) > 0)
        ? sale
          ? "Partially shipped"
          : "Partially received"
        : "Confirmed";
    if (f.status && f.status !== status) continue;
    for (const l of o.lines) {
      if (f.skuId && f.skuId !== l.skuId) continue;
      const outstanding = l.ordered - posted(l) - l.cancelled;
      if (
        report === "needs-stock" &&
        "reserved" in l &&
        outstanding <= l.reserved
      )
        continue;
      const dates =
        "items" in l
          ? l.items.map((i) => day(i.shipment.effective))
          : l.receipts.map((r) => day(r.delivery.effective));
      rows.push({
        cells: {
          reference: o.reference,
          warehouse: o.warehouse.name,
          party,
          status,
          confirmedAt: o.confirmedAt!.toISOString(),
          [sale ? "dispatchDates" : "receiptDates"]: [...new Set(dates)]
            .sort()
            .join(", "),
          line: l.position,
          sku: l.sku.code,
          unit: l.unit,
          ordered: l.ordered,
          [sale ? "shipped" : "received"]: posted(l),
          cancelled: l.cancelled,
          outstanding,
          ...("reserved" in l ? { reserved: l.reserved } : {}),
        },
        sources: [{ kind: sale ? "Sale" : "Purchase", id: o.id }],
      });
    }
  }
  const selected = searched(rows, f);
  return { rows: selected, totals: { count: selected.length } };
}

const quantities = z.array(
  z.object({ lineId: z.string(), quantity: z.number().int().positive() }),
);
const shipmentAudit = z.object({
  shipmentId: z.string(),
  firstDispatch: z
    .array(
      z.object({
        lineId: z.string(),
        outstanding: z.number(),
        dispatched: z.number(),
      }),
    )
    .optional(),
});
export async function dispatches(
  { tx, orgId, customRights }: Context,
  f: Filters,
) {
  const orders = await tx.salesOrder.findMany({
    where: {
      orgId,
      confirmedAt: { not: null },
      warehouseId: f.warehouseId,
      shipments: { some: {} },
    },
    include: {
      customer: true,
      warehouse: true,
      lines: { include: { sku: { select: { code: true } } } },
      shipments: {
        include: {
          items: {
            include: {
              issue: { include: { movement: { include: { reversal: true } } } },
            },
          },
        },
      },
    },
    orderBy: { reference: "asc" },
  });
  const events = await tx.audit.findMany({
    where: {
      orgId,
      target: { in: orders.map((o) => o.id) },
      action: { in: ["sales.shipped", "sales.cancelled"] },
    },
    orderBy: [{ at: "asc" }, { id: "asc" }],
  });
  const rows: Row[] = [];
  for (const order of orders) {
    if (!includes(order.customer.name, f.party)) continue;
    const audits = events.filter((a) => a.target === order.id);
    const postings = audits
      .filter((a) => a.action === "sales.shipped")
      .map((a) => ({
        at: a.at,
        data: shipmentAudit.safeParse(a.changes).data,
      }));
    // New postings snapshot the pre-dispatch lines while the order lock is held.
    const captured = postings.find((p) => p.data?.firstDispatch);
    const ranked = order.shipments.map((shipment) => {
      const sequence = shipment.items.map(
        (i) => i.issue.movement?.postingOrder,
      );
      const earliest =
        sequence.length && sequence.every((n) => n != null)
          ? sequence.reduce((a, b) => (a!.lt(b!) ? a : b))!
          : null;
      return { shipment, earliest };
    });
    const sequenced = ranked.every((r) => r.earliest !== null)
      ? ranked.sort((a, b) => a.earliest!.cmp(b.earliest!))[0]?.shipment
      : undefined;
    const auditOrdered =
      postings.length === order.shipments.length &&
      postings.every((p) =>
        order.shipments.some((s) => s.id === p.data?.shipmentId),
      ) &&
      !postings.slice(1).some((p) => +p.at === +postings[0].at);
    const first =
      order.shipments.find(
        (s) => captured && s.id === captured.data?.shipmentId,
      ) ??
      sequenced ??
      (order.shipments.length === 1
        ? order.shipments[0]
        : auditOrdered
          ? order.shipments.find((s) => s.id === postings[0].data?.shipmentId)
          : undefined);
    const firstPost = postings.find((p) => p.data?.shipmentId === first?.id);
    const date = first ? day(first.effective) : null;
    if (
      date
        ? !inPeriod(date, f)
        : !order.shipments.some((s) => inPeriod(day(s.effective), f))
    )
      continue;
    let evidence = firstPost?.data?.firstDispatch;
    if (
      !evidence &&
      first?.items.length &&
      order.lines.length &&
      order.lines.every((l) => l.cancelled === 0)
    ) {
      evidence = order.lines.map((l) => ({
        lineId: l.id,
        outstanding: l.ordered,
        dispatched:
          first.items.find((i) => i.lineId === l.id)?.issue.quantity ?? 0,
      }));
    }
    if (
      !evidence &&
      first?.items.length &&
      order.lines.length &&
      firstPost &&
      postings.length === order.shipments.length &&
      !postings.some((p) => p !== firstPost && +p.at === +firstPost.at)
    ) {
      // Reconstruct older orders only if every cancelled unit has a dated line audit.
      const cancellations = audits
        .filter((a) => a.action === "sales.cancelled")
        .map((a) => ({
          at: a.at,
          lines: z.object({ lines: quantities }).safeParse(a.changes).data
            ?.lines,
        }));
      const cancelled = (id: string, before: boolean) =>
        cancellations
          .filter((c) => !before || c.at < firstPost.at)
          .flatMap((c) => c.lines ?? [])
          .filter((l) => l.lineId === id)
          .reduce((n, l) => n + l.quantity, 0);
      if (
        cancellations.every((c) => c.lines && +c.at !== +firstPost.at) &&
        order.lines.every((l) => cancelled(l.id, false) === l.cancelled)
      )
        evidence = order.lines.map((l) => ({
          lineId: l.id,
          outstanding: l.ordered - cancelled(l.id, true),
          dispatched:
            first.items.find((i) => i.lineId === l.id)?.issue.quantity ?? 0,
        }));
    }
    const result = evidence
      ? evidence.every((l) => l.dispatched === l.outstanding)
        ? "Complete"
        : "Split"
      : "Excluded";
    rows.push({
      cells: {
        reference: order.reference,
        warehouse: order.warehouse.name,
        customer: order.customer.name,
        firstDispatch: date,
        result,
        reason: evidence
          ? null
          : "Missing reliable first shipment or pre-dispatch line evidence",
      },
      evidence: evidence?.map((observation) => {
        const line = order.lines.find((line) => line.id === observation.lineId);
        return { ...observation, position: line?.position, sku: line?.sku.code, unit: line?.unit };
      }),
      sources: [
        { kind: "Sale", id: order.id },
        ...order.shipments
          .flatMap((s) => s.items)
          .flatMap((i) =>
            (!customRights || customRights.includes("inventory.view")) &&
            i.issue.movement?.reversal?.entryId
              ? [
                  {
                    kind: "Entry",
                    id: i.issue.movement.reversal.entryId,
                    warehouseId: order.warehouseId,
                    skuId: i.issue.skuId,
                    label: "Reversal",
                  },
                ]
              : [],
          ),
      ],
    });
  }
  const all = searched(rows, f),
    eligible = all.filter((r) => r.cells.result !== "Excluded").length,
    complete = all.filter((r) => r.cells.result === "Complete").length;
  return {
    rows: all.filter(
      (r) =>
        !f.cohort ||
        (f.cohort === "Eligible"
          ? r.cells.result !== "Excluded"
          : r.cells.result === f.cohort),
    ),
    totals: {
      complete,
      eligible,
      excluded: all.length - eligible,
      percentage: eligible ? (100 * complete) / eligible : null,
    },
  };
}
