import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { db } from "../apps/api/src/domain";
import { dispatches } from "../apps/api/src/modules/reports/models/orders";
after(() => db.$disconnect());

test("legacy shipment with no pre-dispatch evidence stays in the excluded cohort", async () => {
  const org = await db.organization.create({
    data: {
      name: "Legacy reporting",
      currency: "INR",
      timezone: "UTC",
      warehouses: { create: { name: "Depot" } },
    },
    include: { warehouses: true },
  });
  const orgId = org.id,
    warehouseId = org.warehouses[0].id;
  const customer = await db.customer.create({
    data: { orgId, name: "Legacy buyer" },
  });
  const order = await db.salesOrder.create({
    data: {
      orgId,
      customerId: customer.id,
      reference: "Historical order",
      warehouseId,
      currency: "INR",
      confirmedAt: new Date("2020-04-01"),
    },
  });
  const shipment = await db.shipment.create({
    data: {
      orgId,
      orderId: order.id,
      requestId: randomUUID(),
      payloadHash: "legacy",
      reference: "Historical dispatch",
      effective: new Date("2020-04-07"),
    },
  });
  const actor = await db.user.create({
    data: {
      id: randomUUID(),
      email: randomUUID() + "@example.test",
      name: "Historical clerk",
    },
  });
  const product = await db.product.create({ data: { orgId, name: "Cup" } });
  const sku = await db.sku.create({
    data: { orgId, productId: product.id, code: "CUP" },
  });
  const line = await db.salesLine.create({
    data: {
      orgId,
      orderId: order.id,
      position: 1,
      skuId: sku.id,
      unit: "each",
      price: 1,
      ordered: 4,
      shipped: 3,
      cancelled: 1,
    },
  });
  const issue = await db.issue.create({
    data: {
      orgId,
      skuId: sku.id,
      warehouseId,
      quantity: 3,
      unit: "each",
      issued: shipment.effective,
      postedAt: new Date("2020-04-07"),
      creatorId: actor.id,
      reason: "CUSTOMER_SHIPMENT",
      note: "Legacy dispatch",
      movement: { create: { quantity: -3 } },
    },
  });
  await db.shipmentLine.create({
    data: {
      orgId,
      orderId: order.id,
      shipmentId: shipment.id,
      lineId: line.id,
      issueId: issue.id,
    },
  });
  const run = () =>
    db.$transaction((tx) =>
      dispatches(
        { tx, orgId, userId: "report", role: "Owner" },
        { from: "2020-04-01", to: "2020-04-30" },
      ),
    );
  const report = await run();
  assert.deepEqual(report.totals, {
    complete: 0,
    eligible: 0,
    percentage: null,
    excluded: 1,
  });
  assert.match(String(report.rows[0].cells.reason), /Missing reliable/);
  await db.audit.createMany({
    data: [
      {
        orgId,
        actorId: actor.id,
        target: order.id,
        at: new Date("2020-04-06"),
        action: "sales.cancelled",
        changes: { lines: [{ lineId: line.id, quantity: 1 }] },
      },
      {
        orgId,
        actorId: actor.id,
        target: order.id,
        at: new Date("2020-04-07"),
        action: "sales.shipped",
        changes: {
          shipmentId: shipment.id,
          lines: [{ lineId: line.id, quantity: 3 }],
        },
      },
    ],
  });
  assert.deepEqual((await run()).totals, {
    complete: 1,
    eligible: 1,
    percentage: 100,
    excluded: 0,
  });
});
