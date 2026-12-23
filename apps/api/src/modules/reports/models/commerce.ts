import { Problem, type Context } from "../../../domain";
import { dec, sum } from "../../finance/models/tax";
import { observedOrder } from "../../commerce/models/comparison";
import { source } from "../../commerce/models/contract";
import { readInstallation } from "../../commerce/models/woo-installation";
import { productFacts } from "../../commerce/models/scan";
import { inventory } from "./inventory";
import { searched, type Filters, type Row } from "./table";

function requireSales(ctx: Context) {
  if (ctx.customRights && !ctx.customRights.includes("sales.view"))
    throw new Problem(403, "Sales report access required.");
}
function storeFilter(orgId: string, f: Filters) {
  return { orgId, name: { contains: f.store, mode: "insensitive" as const } };
}
export async function commerceDemand({ tx, orgId }: Context, f: Filters) {
  const lines = await tx.salesLine.findMany({
    where: {
      orgId,
      skuId: f.skuId,
      order: {
        warehouseId: f.warehouseId,
        source: { connection: storeFilter(orgId, f) },
      },
    },
    include: {
      sku: true,
      order: {
        include: { warehouse: true, source: { include: { connection: true } } },
      },
    },
    orderBy: [{ orderId: "asc" }, { position: "asc" }],
  });
  const rows = lines.map((l) => {
    const o = l.order,
      s = o.source!;
    const outstanding = l.ordered - l.cancelled - l.shipped;
    return {
      cells: {
        store: s.connection.name,
        order: s.external,
        line: l.position,
        warehouse: o.warehouse.name,
        sku: l.sku.code,
        unit: l.unit,
        pending: o.confirmedAt ? 0 : outstanding,
        confirmed: o.confirmedAt ? outstanding : 0,
        reserved: l.reserved,
        awaitingStock: o.confirmedAt ? outstanding - l.reserved : 0,
        shipped: l.shipped,
        cancelled: l.cancelled,
      },
      sources: [{ kind: "Sale", id: o.id }],
    };
  });
  const selected = searched(rows, f);
  return { rows: selected, totals: { count: selected.length } };
}
export async function commerceAmounts(ctx: Context, f: Filters) {
  requireSales(ctx);
  const { tx, orgId } = ctx;
  const stores = await tx.commerceConnection.findMany({
    where: storeFilter(orgId, f),
    include: {
      scans: {
        where: { finished: { not: null } },
        orderBy: { started: "desc" },
        take: 1,
        include: { observations: { where: { kind: "order" } } },
      },
      orders: {
        where: { draftId: { not: null } },
        include: {
          draft: {
            include: {
              lines: true,
              financialDocuments: {
                where: { kind: "Invoice", postedAt: { not: null } },
                include: {
                  corrections: {
                    where: { kind: "Credit", postedAt: { not: null } },
                    include: {
                      corrections: {
                        where: { kind: "Refund", postedAt: { not: null } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  const invoiceIds = stores.flatMap((c) =>
    c.orders.flatMap((o) => o.draft!.financialDocuments.map((d) => d.id)),
  );
  const receipts = await tx.financePortion.groupBy({
    by: ["sourceId"],
    where: {
      orgId,
      sourceId: { in: invoiceIds },
      document: { kind: "Customer receipt", postedAt: { not: null } },
    },
    _sum: { amount: true },
  });
  const collected = new Map(
    receipts.map((r) => [r.sourceId, r._sum.amount ?? 0]),
  );
  const rows: Row[] = [];
  for (const c of stores) {
    const observations = new Map(
      c.scans[0]?.observations.map((o) => [o.external, o]),
    );
    for (const order of c.orders) {
      const draft = order.draft!;
      const money = (field: "ordered" | "cancelled" | "shipped") =>
        sum(draft.lines.map((l) => dec(l.price).times(l[field]))).toFixed(2);
      const invoices = draft.financialDocuments;
      const credits = invoices.flatMap((d) => d.corrections);
      const obs = observations.get(order.external);
      const paid = (
        obs ? observedOrder(obs.facts) : source.safeParse(order.snapshot)
      ).data?.paid;
      rows.push({
        cells: {
          store: c.name,
          order: order.external,
          currency: draft.currency,
          ordered: money("ordered"),
          cancelled: money("cancelled"),
          shipped: money("shipped"),
          invoiced: sum(invoices.map((d) => d.amount)).toFixed(2),
          credited: sum(credits.map((d) => d.amount)).toFixed(2),
          collected: sum(invoices.map((d) => collected.get(d.id) ?? 0)).toFixed(
            2,
          ),
          refunded: sum(
            credits.flatMap((d) => d.corrections.map((r) => r.amount)),
          ).toFixed(2),
          storePayment:
            paid === undefined
              ? "Unknown"
              : paid
                ? "Paid"
                : "No payment recorded",
          paymentEvidence: obs ? obs.observed.toISOString() : "Intake snapshot",
        },
        sources: [
          { kind: "Sale", id: draft.id },
          ...invoices.map((d) => ({
            kind: "Finance",
            id: d.id,
            label: d.number ?? d.reference,
          })),
        ],
      });
    }
  }
  const selected = searched(rows, f);
  const totals: Record<string, string | number> = { count: selected.length };
  for (const row of selected)
    for (const k of [
      "ordered",
      "cancelled",
      "shipped",
      "invoiced",
      "credited",
      "collected",
      "refunded",
    ]) {
      const key = row.cells.currency + " " + k;
      totals[key] = dec(totals[key] ?? 0)
        .plus(String(row.cells[k]))
        .toFixed(2);
    }
  return { rows: selected, totals };
}
export async function commerceStock(ctx: Context, f: Filters) {
  requireSales(ctx);
  const stores = await ctx.tx.commerceConnection.findMany({
    where: { ...storeFilter(ctx.orgId, f), kind: "WooCommerce" },
    include: {
      mappings: true,
      scans: {
        where: { finished: { not: null } },
        orderBy: { started: "desc" },
        take: 1,
        include: { observations: { where: { kind: "stock" } } },
      },
    },
  });
  if (!stores.length) return { rows: [], totals: { count: 0 } };
  const positions = (
    await inventory(
      ctx,
      { warehouseId: f.warehouseId, skuId: f.skuId },
      "position",
    )
  ).rows;
  const rows: Row[] = [];
  for (const c of stores) {
    const warehouse =
      c.mappings.find((m) => m.kind === "Warehouse" && m.external === "Main")
        ?.target ?? c.defaultWarehouseId;
    if (f.warehouseId && warehouse !== f.warehouseId) continue;
    const candidates = positions.filter(
      (p) => p.sources[0].warehouseId === warehouse,
    );
    const verified = Boolean(
      warehouse && readInstallation(c)?.comparableWarehouseId === warehouse,
    );
    for (const obs of c.scans[0]?.observations ?? []) {
      const p = productFacts.parse(obs.facts);
      const mapped = c.mappings.find(
        (m) => m.kind === "SKU" && m.external === p.sku,
      );
      const pos = candidates.find((v) =>
        mapped
          ? v.sources[0].skuId === mapped.target
          : c.defaultWarehouseId && v.cells.sku === p.sku,
      );
      if (f.skuId && !pos) continue;
      const available = pos ? Number(pos.cells.available) : null;
      const flag = !pos
        ? "Missing SKU or warehouse mapping"
        : !verified
          ? "Warehouse coverage unverified"
          : pos.cells.unit !== "each"
            ? "Unit differs"
            : p.manage_stock !== true || p.stock_quantity === null
              ? "Store quantity unknown"
              : p.backorders !== "no"
                ? "Backorder policy differs"
                : Date.now() - obs.observed.getTime() > 7200000
                  ? "Stale observation"
                  : "Comparable";
      rows.push({
        cells: {
          store: c.name,
          product: obs.external,
          sku: p.sku ?? "",
          warehouse: pos?.cells.warehouse ?? null,
          storeQuantity: p.stock_quantity,
          sellable: available,
          difference:
            flag === "Comparable" ? p.stock_quantity! - available! : null,
          status: flag,
          observed: obs.observed.toISOString(),
        },
        sources: pos?.sources ?? [],
      });
    }
  }
  const selected = searched(rows, f);
  const notices = stores
    .filter((c) => !c.scans.length)
    .map((c) => ({
      message: c.name + " · Awaiting the first completed WooCommerce scan.",
    }));
  return { rows: selected, totals: { count: selected.length }, notices };
}
