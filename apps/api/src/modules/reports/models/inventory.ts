import { z } from "zod";
import { type Context, label } from "../../../domain";
import { lockStock } from "../../inventory/models/stock";
import { day, includes, searched, type Filters, type Row } from "./table";

const setting = z.object({
  warehouseId: label,
  skuId: label,
  minimum: z.number().int().min(0).max(2147483647).nullable(),
});
export async function setMinimum(ctx: Context, body: unknown) {
  const { orgId, tx, userId } = ctx;
  const { minimum, ...pair } = setting.parse(body);
  const key = { orgId, ...pair };
  await lockStock(ctx, pair.warehouseId, pair.skuId);
  await tx.sku.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: pair.skuId } },
  });
  await tx.warehouse.findUniqueOrThrow({
    where: { orgId_id: { orgId, id: pair.warehouseId } },
  });
  const where = { orgId_warehouseId_skuId: key };
  const before = (await tx.stockMinimum.findUnique({ where }))?.minimum ?? null;
  if (before !== minimum) {
    if (minimum === null) await tx.stockMinimum.delete({ where });
    else
      await tx.stockMinimum.upsert({
        where,
        create: { ...key, minimum },
        update: { minimum },
      });
    await tx.audit.create({
      data: {
        orgId,
        actorId: userId,
        target: pair.skuId,
        action: "inventory.minimum",
        changes: { ...pair, before, minimum },
      },
    });
  }
  return { ...pair, minimum };
}

export async function inventory(ctx: Context, f: Filters, report: string) {
  const { orgId, tx } = ctx;
  const where = { orgId, skuId: f.skuId, warehouseId: f.warehouseId };
  const [skus, locations, minima, holds, reservations, movements] =
    await Promise.all([
      tx.sku.findMany({
        where: { orgId, id: f.skuId },
        orderBy: { code: "asc" },
      }),
      tx.warehouse.findMany({
        where: { orgId, id: f.warehouseId },
        orderBy: { name: "asc" },
      }),
      tx.stockMinimum.findMany({ where }),
      tx.stockEntry.groupBy({
        by: ["warehouseId", "skuId"],
        where,
        _sum: { holdDelta: true },
      }),
      tx.salesLine.groupBy({
        by: ["skuId", "orderId"],
        where: {
          orgId,
          skuId: f.skuId,
          reserved: { gt: 0 },
          order: { warehouseId: f.warehouseId },
        },
        _sum: { reserved: true },
      }),
      tx.movement.findMany({
        where: {
          OR: [
            { receipt: where },
            { issue: where },
            { entry: { orgId, skuId: f.skuId }, warehouseId: f.warehouseId },
            {
              transfer: {
                orgId,
                skuId: f.skuId,
                OR: f.warehouseId
                  ? [
                      { sourceId: f.warehouseId },
                      { destinationId: f.warehouseId },
                    ]
                  : undefined,
              },
            },
          ],
        },
        include: { receipt: true, issue: true, entry: true, transfer: true },
        orderBy: [{ postingOrder: "asc" }, { id: "asc" }],
      }),
    ]);
  const orders = await tx.salesOrder.findMany({
    where: { orgId, id: { in: reservations.map((r) => r.orderId) } },
    select: { id: true, warehouseId: true },
  });
  const purchasing =
    !ctx.customRights || ctx.customRights.includes("purchasing.view");
  const incoming =
    report === "below-minimum" && purchasing
      ? await tx.purchaseLine.findMany({
          where: {
            orgId,
            skuId: f.skuId,
            order: { confirmedAt: { not: null }, warehouseId: f.warehouseId },
          },
          include: { order: true },
        })
      : [];
  const rows: Row[] = [];
  const key = (location: string, sku: string) =>
    JSON.stringify([location, sku]);
  const positions = new Map<
    string,
    { opening: number; inbound: number; outbound: number; onHand: number }
  >();
  const names = new Map(locations.map((w) => [w.id, w.name]));
  const products = new Map(skus.map((s) => [s.id, s]));
  const orderLocations = new Map(orders.map((o) => [o.id, o.warehouseId]));
  const reservedByPair = new Map<string, number>();
  for (const r of reservations) {
    const pair = key(orderLocations.get(r.orderId)!, r.skuId);
    reservedByPair.set(
      pair,
      (reservedByPair.get(pair) ?? 0) + (r._sum.reserved ?? 0),
    );
  }
  const heldByPair = new Map(
    holds.map((h) => [key(h.warehouseId, h.skuId), h._sum.holdDelta ?? 0]),
  );
  const minimumByPair = new Map(
    minima.map((m) => [key(m.warehouseId, m.skuId), m.minimum]),
  );
  const history = report === "movements";
  const daily = new Map<string, number>();
  for (const m of movements) {
    const doc = m.receipt ?? m.issue ?? m.transfer ?? m.entry!;
    const warehouseId =
      m.warehouseId ??
      m.receipt?.warehouseId ??
      m.issue?.warehouseId ??
      (m.quantity > 0 ? m.transfer!.destinationId : m.transfer!.sourceId);
    if (!names.has(warehouseId)) continue;
    const sku = products.get(doc.skuId)!;
    const date = day(
      m.receipt?.received ??
        m.issue?.issued ??
        m.transfer?.transferred ??
        m.entry!.effective,
    );
    const kind = m.receipt
      ? "Receipt"
      : m.issue
        ? "Issue"
        : m.transfer
          ? "Transfer"
          : "Entry";
    const type = m.entry?.kind ?? kind;
    const reference =
      m.receipt?.reference || m.issue?.note || m.entry?.reason || doc.id;
    if (history && f.to && date > f.to) continue;
    const id = key(warehouseId, sku.id);
    const p = positions.get(id) ?? {
      opening: 0,
      inbound: 0,
      outbound: 0,
      onHand: 0,
    };
    positions.set(id, p);
    p.onHand += m.quantity;
    if (f.from && date < f.from) p.opening += m.quantity;
    else {
      daily.set(date, (daily.get(date) ?? 0) + m.quantity);
      if (m.quantity > 0) p.inbound += m.quantity;
      else p.outbound -= m.quantity;
      if (history && includes(type, f.type) && includes(reference, f.reference))
        rows.push({
          cells: {
            date,
            warehouse: names.get(warehouseId)!,
            sku: sku.code,
            unit: sku.unit,
            type,
            reference,
            quantity: m.quantity,
          },
          sources: [{ kind, id: doc.id, skuId: sku.id, warehouseId }],
        });
    }
  }
  const balances: Row[] = [];
  for (const w of locations)
    for (const sku of skus) {
      const p = positions.get(key(w.id, sku.id));
      const source = {
        kind: "Stock",
        id: sku.id,
        skuId: sku.id,
        warehouseId: w.id,
      };
      const base = { warehouse: w.name, sku: sku.code, unit: sku.unit };
      if (history) {
        if (p)
          balances.push({
            cells: {
              ...base,
              opening: p.opening,
              in: p.inbound,
              out: p.outbound,
              closing: p.onHand,
            },
            sources: [source],
          });
        continue;
      }
      const pair = key(w.id, sku.id);
      const minimum = minimumByPair.get(pair) ?? null;
      const held = heldByPair.get(pair) ?? 0;
      const reserved = reservedByPair.get(pair) ?? 0;
      const onHand = p?.onHand ?? 0,
        available = onHand - held - reserved;
      if (
        report === "below-minimum" &&
        (minimum === null || available >= minimum)
      )
        continue;
      const row: Row = {
        cells: { ...base, onHand, held, reserved, available, minimum },
        sources: [source],
      };
      if (report === "below-minimum") {
        row.cells.shortfall = minimum! - available;
        if (purchasing) {
          const lines = incoming.filter(
            (l) =>
              l.order.warehouseId === w.id &&
              l.skuId === sku.id &&
              l.ordered > l.received + l.cancelled,
          );
          row.cells.incoming = lines.reduce(
            (n, l) => n + l.ordered - l.received - l.cancelled,
            0,
          );
          row.sources.push(
            ...lines.map((l) => ({
              kind: "Purchase",
              id: l.orderId,
              label:
                l.order.reference +
                " · " +
                (l.ordered - l.received - l.cancelled) +
                " " +
                l.unit,
            })),
          );
        }
      }
      rows.push(row);
    }
  if (history)
    rows.sort((a, b) =>
      String(a.cells.date).localeCompare(String(b.cells.date)),
    );
  const selected = searched(rows, f);
  let closing = balances.reduce((n, r) => n + Number(r.cells.opening), 0);
  const points =
    history && f.skuId
      ? [...daily.keys()]
          .sort()
          .map((date) => {
            closing += daily.get(date)!;
            return { date, value: closing };
          })
          .filter((p) => selected.some((r) => r.cells.date === p.date))
      : [];
  const detail = selected.filter((r) => !f.point || r.cells.date === f.point);
  return { rows: detail, balances, points, totals: { count: detail.length } };
}
