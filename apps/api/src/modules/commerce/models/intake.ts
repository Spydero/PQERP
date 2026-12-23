import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  Prisma,
  type CommerceConnection,
  type CommerceOrder,
} from "@prisma/client";
import { db, Problem, type Context } from "../../../domain";
import * as sales from "../../sales/models/orders";
import { amounts, dec, sum } from "../../finance/models/tax";
import { instant, source, type Source } from "./contract";
import { fetchOrder } from "./shopify";

type Tx = Prisma.TransactionClient;
export async function connection(tx: Tx, id: string, orgId?: string) {
  await tx.$queryRaw`SELECT id FROM "CommerceConnection" WHERE id=${id} FOR UPDATE`;
  return tx.commerceConnection.findFirstOrThrow({ where: { id, orgId } });
}
export function event(tx: Tx, orderId: string, action: string, detail: string) {
  return tx.commerceEvent.create({ data: { orderId, action, detail } });
}
function comparable(s: Source) {
  return {
    ...s,
    paid: undefined,
    customerName: undefined,
    createdAt: instant.safeParse(s.createdAt).success
      ? new Date(s.createdAt!).toISOString()
      : s.createdAt,
    lines: [...s.lines].sort((a, b) => a.id.localeCompare(b.id)),
  };
}
// All producers and processors serialize on the connection row.
export async function accept(
  tx: Tx,
  c: CommerceConnection,
  external: string,
  s: Source | null,
  action: string,
  detail: string,
  signal?: { created?: string; cancelled: boolean },
) {
  if (!c.enabled) throw new Problem(403, "Connection paused.");
  const where = { connectionId_external: { connectionId: c.id, external } };
  const old = await tx.commerceOrder.findUnique({ where });
  const previous = old?.snapshot ? source.parse(old.snapshot) : null;
  const differs = !!(
    previous &&
    s &&
    !isDeepStrictEqual(comparable(previous), comparable(s))
  );
  const receivedTime = s?.createdAt ?? signal?.created;
  const timeChanged =
    old?.created != null &&
    receivedTime != null &&
    old.created !== receivedTime &&
    (!instant.safeParse(old.created).success ||
      !instant.safeParse(receivedTime).success ||
      Date.parse(old.created) !== Date.parse(receivedTime));
  const conflict =
    !!old?.conflict ||
    differs ||
    !!signal?.cancelled ||
    timeChanged ||
    (!!s && s.state !== "open");
  const reason = conflict
    ? signal?.cancelled
      ? "Upstream order is cancelled."
      : timeChanged
        ? "Original creation time changed."
        : s && s.state !== "open"
          ? "Upstream order is " + s.state + "."
          : old?.conflict
            ? old.reason
            : "Source order changed."
    : "";
  const data = {
    status: conflict ? "Review" : "Pending",
    reason,
    conflict,
    retryAt: new Date(),
    created: old?.created ?? receivedTime ?? null,
    ...(s && !previous ? { snapshot: s } : {}),
  };
  const row = await tx.commerceOrder.upsert({
    where,
    create: { orgId: c.orgId, connectionId: c.id, external, ...data },
    update: data,
  });
  await event(tx, row.id, action, detail);
  if (timeChanged || signal?.cancelled || differs || (s && s.state !== "open"))
    await event(tx, row.id, "Discrepancy", JSON.stringify(s ?? signal));
  return row;
}
async function importDraft(
  ctx: Context,
  c: CommerceConnection,
  row: CommerceOrder,
  s: Source,
) {
  if (!instant.safeParse(row.created).success)
    throw new Problem(409, "Original creation time is missing or ambiguous.");
  if (+new Date(row.created!) < +c.cutover)
    throw new Problem(
      409,
      "Before cutover. Reconcile existing commitments individually.",
    );
  if (
    s.lines.length < 1 ||
    s.lines.length > 50 ||
    new Set(s.lines.map((l) => l.id)).size !== s.lines.length
  )
    throw new Problem(409, "Review line count and external line identities.");
  const { tx, orgId } = ctx;
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  const profile = await tx.financeProfile.findUnique({ where: { orgId } });
  if (
    s.currency !== org.currency ||
    [s.discount, s.tax, s.shipping].some((v) => !dec(v).isZero()) ||
    (profile && profile.mode !== "Verification tax disabled")
  )
    throw new Problem(
      409,
      "Review currency, discounts, charges or tax treatment.",
    );
  const total = sum(
    s.lines.map(
      (l) => amounts(l.price, l.quantity, s.basis === "Inclusive", []).amount,
    ),
  );
  if (!total.equals(s.total))
    throw new Problem(409, "Source total differs from billing line totals.");
  const mappings = await tx.commerceMapping.findMany({
    where: { connectionId: c.id },
  });
  function mapped(kind: string, external: string) {
    return mappings.find(m => m.kind === kind && m.external === external)?.target;
  }
  function missing(kind: string, external: string): never {
    throw new Problem(409, "Missing or ambiguous " + kind + " mapping: " + (external || "(unspecified)"));
  }
  const locations = new Set(s.lines.map(line => line.location));
  if (locations.size !== 1)
    throw new Problem(409, "Order spans multiple fulfilment locations.");
  const location = s.lines[0].location;
  const warehouseId = mapped("Warehouse", location) ?? (location ? c.defaultWarehouseId : null) ?? missing("Warehouse", location);
  const explicitIds = mappings.filter(m => m.kind === "SKU").map(m => m.target);
  const codes = c.defaultWarehouseId ? s.lines.map(line => line.sku).filter(Boolean) : [];
  const skus = await tx.sku.findMany({where: {orgId, OR:[{id:{in:explicitIds}}, {code:{in:codes}}]}});
  const lines = s.lines.map(l => {
    const id = mapped("SKU", l.sku);
    const sku = id ? skus.find(v => v.id === id) :
      c.defaultWarehouseId && l.sku ? skus.find(v => v.code === l.sku) : undefined;
    if (!sku) missing("SKU", l.sku);
    if (sku.unit !== l.unit)
      throw new Problem(409, "Review SKU or unit mapping: " + l.sku);
    return { skuId: sku.id, ordered: l.quantity, price: l.price };
  });
  let customerId = mapped("Customer", s.customer);
  if (!customerId) {
    if (!c.defaultWarehouseId) missing("Customer", s.customer);
    // Display names are labels. Only the connection-scoped source ID identifies a buyer.
    const display = s.customer && s.customerName?.trim() || (c.name + " · " + (s.customer || "Guest checkout")).slice(0,160);
    const collision = await tx.customer.findUnique({where:{orgId_name:{orgId,name:display}}});
    const name = collision ? display.slice(0,120) + " · " + randomUUID() : display;
    const customer = await sales.addCustomer(ctx, name);
    customerId = customer.id;
    await tx.commerceMapping.create({data:{
      connectionId:c.id,kind:"Customer",external:s.customer,target:customerId,
    }});
  }
  const input = sales.draft.safeParse({
    reference: "Commerce " + row.id,
    priceBasis: s.basis,
    customerId,
    warehouseId,
    lines,
  });
  if (!input.success)
    throw new Problem(409, "Quantities or prices exceed Sales precision.");
  const order = await sales.create(ctx, input.data, row.id);
  for (const l of order.lines)
    await tx.salesLine.update({
      where: { id: l.id },
      data: { externalLineId: s.lines[l.position - 1].id },
    });
  return order.id;
}
export async function processOrder(
  tx: Tx,
  c: CommerceConnection,
  row: CommerceOrder,
) {
  if (row.status !== "Pending" || !c.enabled) return;
  let draftId = row.draftId;
  let reason = "";
  let status = "Imported";
  try {
    if (
      c.kind === "Shopify" &&
      (!row.snapshot || row.reason === "Fetch Shopify order")
    ) {
      const snapshot = await fetchOrder(c, row.external);
      row = await accept(
        tx,
        c,
        row.external,
        snapshot,
        "Verified",
        "Read from installed shop",
      );
      if (row.conflict) return;
    }
    if (row.conflict)
      throw new Problem(409, "Source discrepancy requires review.");
    if (!draftId) {
      await tx.$executeRaw`SAVEPOINT commerce_draft`;
      try {
        draftId = await importDraft(
          { tx, orgId: c.orgId, userId: c.actorId, role: "Operator" },
          c,
          row,
          source.parse(row.snapshot),
        );
      } catch (error) {
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT commerce_draft`;
        throw error;
      }
      await tx.$executeRaw`RELEASE SAVEPOINT commerce_draft`;
    }
  } catch (error) {
    if (!(error instanceof Problem) || error.status >= 500) throw error;
    status = "Review";
    reason = error.message;
  }
  await tx.commerceOrder.update({
    where: { id: row.id },
    data: { draftId, status, reason },
  });
  await event(tx, row.id, status, reason || draftId!);
}
export async function workOnce() {
  const rows = await db.commerceOrder.findMany({
    where: {
      status: "Pending",
      retryAt: { lte: new Date() },
      connection: { enabled: true },
    },
    orderBy: { retryAt: "asc" },
    take: 16,
    select: { id: true, connectionId: true },
  });
  for (const item of rows)
    await db
      .$transaction(
        async (tx) => {
          const c = await connection(tx, item.connectionId);
          const row = await tx.commerceOrder.findUniqueOrThrow({
            where: { id: item.id },
          });
          if (row.retryAt > new Date()) return;
          await processOrder(tx, c, row);
        },
        { timeout: 20000 },
      )
      .catch(async () => {
        // The draft transaction rolled back. Record retry separately, after rechecking state.
        await db.$transaction(async (tx) => {
          await connection(tx, item.connectionId);
          const updated = await tx.commerceOrder.updateMany({
            where: {
              id: item.id,
              status: "Pending",
              retryAt: { lte: new Date() },
            },
            data: { retryAt: new Date(Date.now() + 30000) },
          });
          if (updated.count)
            await event(
              tx,
              item.id,
              "Retry",
              "Processing failed. Retrying in 30 seconds.",
            );
        });
      });
}
export function startWorker() {
  const tick = async () => {
    try {
      await workOnce();
    } catch {
      console.error("Commerce queue unavailable.");
    } finally {
      setTimeout(tick, 1000).unref();
    }
  };
  void tick();
}
